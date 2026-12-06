"""
Import service: validates an uploaded file and writes valid rows to the database.

Pipeline for one file:
  1. Record an ImportBatch (status "processing") so every attempt is in the history.
  2. Reject the whole file if it is unreadable, too large, missing required
     columns, or byte-identical to a file already imported for the same entity.
  3. Validate each row (types, required values, ranges, no future dates).
  4. Detect duplicates inside the file (by natural key; first occurrence wins).
  5. Resolve references (store codes, SKUs, supplier codes) against the database.
  6. Insert new rows; for rows whose key already exists, skip or update them
     according to the duplicate policy.
  7. Store per-row errors and final counts on the batch.

Valid rows are written in a single transaction: either all of them are saved
or, on a database error, none are and the batch is marked "failed".
"""
import hashlib
import logging
from dataclasses import dataclass, field
from datetime import datetime, timezone
from enum import StrEnum
from typing import Any

from pydantic import ValidationError
from sqlalchemy import insert, select, update
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.ingestion.readers import FileFormatError, read_tabular
from app.ingestion.rows import ENTITY_SPECS, EntitySpec
from app.models import (
    Category,
    ImportBatch,
    ImportRowError,
    InventorySnapshot,
    Product,
    SalesRecord,
    Store,
    Supplier,
)

log = logging.getLogger(__name__)

MAX_STORED_ERRORS = 1000
CHUNK = 2000


class DuplicatePolicy(StrEnum):
    SKIP = "skip"      # keep the existing database row, ignore the uploaded one
    UPDATE = "update"  # overwrite the existing row with the uploaded values


class BatchStatus(StrEnum):
    PROCESSING = "processing"
    COMPLETED = "completed"
    COMPLETED_WITH_ERRORS = "completed_with_errors"
    FAILED = "failed"


@dataclass
class _RowError:
    row_number: int
    column: str | None
    code: str
    message: str
    raw_value: Any = None


@dataclass
class _Outcome:
    inserted: int = 0
    updated: int = 0
    skipped_existing: int = 0
    duplicate_in_file: int = 0
    errors: list[_RowError] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


class ImportAborted(Exception):
    """A file-level problem: nothing from the file is written."""

    def __init__(self, message: str, error: _RowError | None = None):
        super().__init__(message)
        self.error = error


def run_import(
    session: Session,
    *,
    entity: str,
    filename: str,
    content: bytes,
    duplicate_policy: DuplicatePolicy = DuplicatePolicy.SKIP,
    is_synthetic: bool = False,
    allow_duplicate_file: bool = False,
) -> ImportBatch:
    spec = ENTITY_SPECS[entity]
    settings = get_settings()
    sha = hashlib.sha256(content).hexdigest()

    batch = ImportBatch(
        entity_type=entity,
        file_name=(filename or "upload")[:255],
        file_sha256=sha,
        file_size_bytes=len(content),
        status=BatchStatus.PROCESSING,
        duplicate_policy=str(duplicate_policy),
        is_synthetic=is_synthetic,
    )
    session.add(batch)
    session.commit()

    try:
        if not allow_duplicate_file:
            previous = session.scalar(
                select(ImportBatch.id)
                .where(
                    ImportBatch.entity_type == entity,
                    ImportBatch.file_sha256 == sha,
                    ImportBatch.id != batch.id,
                    ImportBatch.status.in_(
                        [BatchStatus.COMPLETED, BatchStatus.COMPLETED_WITH_ERRORS]
                    ),
                )
                .order_by(ImportBatch.id.desc())
                .limit(1)
            )
            if previous is not None:
                raise ImportAborted(
                    f"This exact file was already imported in batch #{previous}. "
                    "Set allow_duplicate_file=true to import it again."
                )

        try:
            table = read_tabular(content, filename)
        except FileFormatError as exc:
            raise ImportAborted(str(exc)) from exc

        if not table.rows:
            raise ImportAborted("The file has a header row but no data rows.")
        if len(table.rows) > settings.max_import_rows:
            raise ImportAborted(
                f"The file has {len(table.rows)} rows; the limit is {settings.max_import_rows}."
            )

        rows, notes = _apply_aliases(spec, table.headers, table.rows)
        batch.rows_total = len(rows)

        outcome = _process(session, spec, rows, duplicate_policy, batch.id)
        outcome.notes = notes + outcome.notes
        _finish(batch, outcome)
        _store_errors(session, batch, outcome.errors)
        session.commit()
    except ImportAborted as exc:
        session.rollback()
        batch.status = BatchStatus.FAILED
        batch.message = str(exc)
        batch.finished_at = datetime.now(timezone.utc)
        if exc.error is not None:
            _store_errors(session, batch, [exc.error])
        session.commit()
    except Exception:
        log.exception("Import batch %s failed with an unexpected error", batch.id)
        session.rollback()
        batch.status = BatchStatus.FAILED
        batch.rows_inserted = batch.rows_updated = batch.rows_skipped_existing = 0
        batch.message = "Unexpected error while saving rows; nothing from this file was saved."
        batch.finished_at = datetime.now(timezone.utc)
        session.commit()

    session.refresh(batch)
    return batch


# ---------------------------------------------------------------------------
# Header handling
# ---------------------------------------------------------------------------


def _apply_aliases(
    spec: EntitySpec, headers: list[str], rows: list[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[str]]:
    mapping: dict[str, str] = {}
    for h in headers:
        canonical = h if h in spec.columns else spec.aliases.get(h)
        if canonical and canonical not in mapping.values():
            mapping[h] = canonical

    present = set(mapping.values())
    missing = [c for c in spec.required if c not in present]
    if missing:
        raise ImportAborted(
            "Missing required column(s): "
            + ", ".join(missing)
            + f". Expected columns: {', '.join(spec.columns)}.",
            _RowError(1, ", ".join(missing), "missing_column", "Required column not found in header row"),
        )

    notes = []
    ignored = [h for h in headers if h not in mapping]
    if ignored:
        notes.append("Ignored unrecognised column(s): " + ", ".join(ignored) + ".")
    renamed = [f"{h}->{c}" for h, c in mapping.items() if h != c]
    if renamed:
        notes.append("Mapped column(s): " + ", ".join(renamed) + ".")

    out = [{mapping[k]: v for k, v in r.items() if k in mapping} for r in rows]
    return out, notes


# ---------------------------------------------------------------------------
# Row processing
# ---------------------------------------------------------------------------


def _validate_rows(
    spec: EntitySpec, rows: list[dict[str, Any]], outcome: _Outcome
) -> list[tuple[int, Any]]:
    """Validate rows and drop in-file duplicates. Returns (row_number, model) pairs."""
    valid: list[tuple[int, Any]] = []
    first_seen: dict[tuple, int] = {}
    for idx, raw in enumerate(rows):
        row_number = idx + 2  # header is spreadsheet row 1
        try:
            model = spec.row_model.model_validate(raw)
        except ValidationError as exc:
            for err in exc.errors():
                col = str(err["loc"][0]) if err["loc"] else None
                msg = err["msg"].removeprefix("Value error, ")
                outcome.errors.append(
                    _RowError(row_number, col, err["type"], msg, raw.get(col) if col else None)
                )
            continue

        key = tuple(_key_part(getattr(model, k)) for k in spec.key)
        if key in first_seen:
            outcome.duplicate_in_file += 1
            outcome.errors.append(
                _RowError(
                    row_number,
                    ", ".join(spec.key),
                    "duplicate_in_file",
                    f"Same key as row {first_seen[key]}; only the first occurrence is used",
                    " / ".join(str(k) for k in key),
                )
            )
            continue
        first_seen[key] = row_number
        valid.append((row_number, model))
    return valid


def _key_part(value: Any) -> Any:
    # Codes and SKUs are case-sensitive, matching the database's unique constraints.
    return value


def _process(
    session: Session,
    spec: EntitySpec,
    rows: list[dict[str, Any]],
    policy: DuplicatePolicy,
    batch_id: int,
) -> _Outcome:
    outcome = _Outcome()
    valid = _validate_rows(spec, rows, outcome)
    handler = {
        "stores": _write_stores,
        "suppliers": _write_suppliers,
        "products": _write_products,
        "sales": _write_sales,
        "inventory": _write_inventory,
    }[spec.name]
    handler(session, valid, policy, batch_id, outcome)
    return outcome


def _upsert_master(
    session: Session,
    model: type,
    key_col: str,
    values: list[dict[str, Any]],
    policy: DuplicatePolicy,
    outcome: _Outcome,
    insert_defaults: dict[str, Any] | None = None,
) -> None:
    """Insert or update master-data rows identified by a unique code column.

    `insert_defaults` fill blank optional fields on new rows only; on update,
    blank cells leave the stored value unchanged.
    """
    if not values:
        return
    col = getattr(model, key_col)
    existing: dict[str, int] = {}
    keys = [v[key_col] for v in values]
    for i in range(0, len(keys), CHUNK):
        for code, id_ in session.execute(select(col, model.id).where(col.in_(keys[i : i + CHUNK]))):
            existing[code] = id_

    to_insert, to_update = [], []
    for v in values:
        if v[key_col] in existing:
            if policy == DuplicatePolicy.UPDATE:
                to_update.append({**v, "id": existing[v[key_col]]})
            else:
                outcome.skipped_existing += 1
        else:
            to_insert.append({**(insert_defaults or {}), **v})
    if to_insert:
        # Bulk insert needs every row to carry the same keys.
        all_keys = set().union(*(r.keys() for r in to_insert))
        to_insert = [{k: r.get(k) for k in all_keys} for r in to_insert]
        session.execute(insert(model), to_insert)
    if to_update:
        session.execute(update(model), to_update)
    outcome.inserted += len(to_insert)
    outcome.updated += len(to_update)


def _drop_none(d: dict[str, Any], keep: tuple[str, ...] = ()) -> dict[str, Any]:
    """Blank optional cells must not overwrite stored values on update."""
    return {k: v for k, v in d.items() if v is not None or k in keep}


def _write_stores(session, valid, policy, batch_id, outcome):
    values = [
        _drop_none(
            {
                "code": m.store_code,
                "name": m.store_name,
                "city": m.city,
                "region": m.region,
                "is_active": m.is_active,
                "import_batch_id": batch_id,
            }
        )
        for _, m in valid
    ]
    _upsert_master(session, Store, "code", values, policy, outcome, {"is_active": True})


def _write_suppliers(session, valid, policy, batch_id, outcome):
    values = [
        _drop_none(
            {
                "code": m.supplier_code,
                "name": m.supplier_name,
                "lead_time_days": m.lead_time_days,
                "lead_time_std_days": m.lead_time_std_days,
                "import_batch_id": batch_id,
            }
        )
        for _, m in valid
    ]
    _upsert_master(session, Supplier, "code", values, policy, outcome)


def _write_products(session, valid, policy, batch_id, outcome):
    supplier_ids = dict(session.execute(select(Supplier.code, Supplier.id)).all())

    # Reject rows with unknown suppliers before creating any categories, so a
    # rejected row never leaves a stray category behind.
    accepted = []
    for row_number, m in valid:
        if m.supplier_code and m.supplier_code not in supplier_ids:
            outcome.errors.append(
                _RowError(row_number, "supplier_code", "unknown_reference",
                          "Supplier code not found; import suppliers first", m.supplier_code)
            )
            continue
        accepted.append((row_number, m))

    # Categories are matched case-insensitively and created on first use.
    category_ids = {n.lower(): i for n, i in session.execute(select(Category.name, Category.id))}
    created = 0
    for _, m in accepted:
        if m.category and m.category.lower() not in category_ids:
            cat = Category(name=m.category)
            session.add(cat)
            session.flush()
            category_ids[m.category.lower()] = cat.id
            created += 1
    if created:
        outcome.notes.append(f"Created {created} new categor{'y' if created == 1 else 'ies'}.")

    values = []
    for _, m in accepted:
        supplier_id = supplier_ids.get(m.supplier_code) if m.supplier_code else None
        values.append(
            _drop_none(
                {
                    "sku": m.sku,
                    "name": m.product_name,
                    "category_id": category_ids.get(m.category.lower()) if m.category else None,
                    "supplier_id": supplier_id,
                    "unit_cost": m.unit_cost,
                    "unit_price": m.unit_price,
                    "is_active": m.is_active,
                    "import_batch_id": batch_id,
                }
            )
        )
    _upsert_master(session, Product, "sku", values, policy, outcome, {"is_active": True})


def _resolve_store_product(
    session: Session, valid, outcome: _Outcome
) -> list[tuple[int, Any, int, int]]:
    store_ids = dict(session.execute(select(Store.code, Store.id)).all())
    product_ids = dict(session.execute(select(Product.sku, Product.id)).all())
    resolved = []
    for row_number, m in valid:
        sid = store_ids.get(m.store_code)
        pid = product_ids.get(m.sku)
        if sid is None:
            outcome.errors.append(_RowError(row_number, "store_code", "unknown_reference",
                                            "Store code not found; import stores first", m.store_code))
        if pid is None:
            outcome.errors.append(_RowError(row_number, "sku", "unknown_reference",
                                            "SKU not found; import products first", m.sku))
        if sid is not None and pid is not None:
            resolved.append((row_number, m, sid, pid))
    return resolved


def _upsert_facts(
    session: Session,
    model: type,
    date_col: str,
    values: list[dict[str, Any]],
    policy: DuplicatePolicy,
    outcome: _Outcome,
) -> None:
    if not values:
        return
    dcol = getattr(model, date_col)
    dates = [v[date_col] for v in values]
    store_set = sorted({v["store_id"] for v in values})
    product_set = sorted({v["product_id"] for v in values})
    existing: dict[tuple[int, int, Any], int] = {}
    for i in range(0, len(product_set), CHUNK):
        stmt = select(model.id, model.store_id, model.product_id, dcol).where(
            dcol >= min(dates),
            dcol <= max(dates),
            model.store_id.in_(store_set),
            model.product_id.in_(product_set[i : i + CHUNK]),
        )
        for id_, s, p, d in session.execute(stmt):
            existing[(s, p, d)] = id_

    to_insert, to_update = [], []
    for v in values:
        key = (v["store_id"], v["product_id"], v[date_col])
        if key in existing:
            if policy == DuplicatePolicy.UPDATE:
                to_update.append({**v, "id": existing[key]})
            else:
                outcome.skipped_existing += 1
        else:
            to_insert.append(v)
    for i in range(0, len(to_insert), CHUNK):
        session.execute(insert(model), to_insert[i : i + CHUNK])
    for i in range(0, len(to_update), CHUNK):
        session.execute(update(model), to_update[i : i + CHUNK])
    outcome.inserted += len(to_insert)
    outcome.updated += len(to_update)


def _write_sales(session, valid, policy, batch_id, outcome):
    values = [
        {
            "store_id": sid,
            "product_id": pid,
            "sales_date": m.sales_date,
            "units_sold": m.units_sold,
            "revenue": m.revenue,
            "on_promotion": bool(m.on_promotion),
            "import_batch_id": batch_id,
        }
        for _, m, sid, pid in _resolve_store_product(session, valid, outcome)
    ]
    _upsert_facts(session, SalesRecord, "sales_date", values, policy, outcome)


def _write_inventory(session, valid, policy, batch_id, outcome):
    values = [
        {
            "store_id": sid,
            "product_id": pid,
            "snapshot_date": m.snapshot_date,
            "on_hand": m.on_hand,
            "on_order": m.on_order or 0,
            "import_batch_id": batch_id,
        }
        for _, m, sid, pid in _resolve_store_product(session, valid, outcome)
    ]
    _upsert_facts(session, InventorySnapshot, "snapshot_date", values, policy, outcome)


# ---------------------------------------------------------------------------
# Batch bookkeeping
# ---------------------------------------------------------------------------


def _finish(batch: ImportBatch, outcome: _Outcome) -> None:
    rejected_rows = {e.row_number for e in outcome.errors if e.code != "duplicate_in_file"}
    batch.rows_inserted = outcome.inserted
    batch.rows_updated = outcome.updated
    batch.rows_skipped_existing = outcome.skipped_existing
    batch.rows_duplicate_in_file = outcome.duplicate_in_file
    batch.rows_rejected = len(rejected_rows)
    written = outcome.inserted + outcome.updated + outcome.skipped_existing
    if not outcome.errors:
        batch.status = BatchStatus.COMPLETED
    elif written == 0:
        batch.status = BatchStatus.FAILED
    else:
        batch.status = BatchStatus.COMPLETED_WITH_ERRORS
    notes = list(outcome.notes)
    if len(outcome.errors) > MAX_STORED_ERRORS:
        notes.append(f"Showing the first {MAX_STORED_ERRORS} of {len(outcome.errors)} errors.")
    if batch.status == BatchStatus.FAILED:
        notes.insert(0, "No rows were accepted.")
    batch.message = " ".join(notes) or None
    batch.finished_at = datetime.now(timezone.utc)


def _store_errors(session: Session, batch: ImportBatch, errors: list[_RowError]) -> None:
    for e in errors[:MAX_STORED_ERRORS]:
        raw = None if e.raw_value is None else str(e.raw_value)[:200]
        session.add(
            ImportRowError(
                batch_id=batch.id,
                row_number=e.row_number,
                column=(e.column or None) and e.column[:64],
                error_code=e.code[:48],
                message=e.message[:500],
                raw_value=raw,
            )
        )
