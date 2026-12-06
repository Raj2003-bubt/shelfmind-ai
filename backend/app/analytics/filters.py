"""
Analytics filters: turn query parameters into SQL conditions, and describe the
data behind every answer (period, filters, record counts, synthetic vs real).
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import Session

from app.analytics.schemas import DataScope
from app.models import Category, ImportBatch, Product, SalesRecord, Store

DEFAULT_PERIOD_DAYS = 90
MAX_PERIOD_DAYS = 3 * 366


class FilterError(ValueError):
    """Invalid or unknown filter value (reported to the client as HTTP 422)."""


@dataclass(frozen=True)
class SalesFilter:
    start: date
    end: date
    store_ids: tuple[int, ...] | None = None
    product_ids: tuple[int, ...] | None = None
    category_id: int | None = None
    store_codes: tuple[str, ...] = ()
    skus: tuple[str, ...] = ()
    category: str | None = None

    @property
    def days(self) -> int:
        return (self.end - self.start).days + 1

    def dimension_conditions(self) -> list[ColumnElement[bool]]:
        """Store/product/category conditions (no dates)."""
        conds: list[ColumnElement[bool]] = []
        if self.store_ids is not None:
            conds.append(SalesRecord.store_id.in_(self.store_ids))
        if self.product_ids is not None:
            conds.append(SalesRecord.product_id.in_(self.product_ids))
        if self.category_id is not None:
            conds.append(
                SalesRecord.product_id.in_(select(Product.id).where(Product.category_id == self.category_id))
            )
        return conds

    def conditions(self) -> list[ColumnElement[bool]]:
        return [
            SalesRecord.sales_date >= self.start,
            SalesRecord.sales_date <= self.end,
            *self.dimension_conditions(),
        ]

    def shifted(self, days: int) -> SalesFilter:
        """Same filter for the preceding period of equal length."""
        return SalesFilter(
            start=self.start - timedelta(days=days),
            end=self.end - timedelta(days=days),
            store_ids=self.store_ids,
            product_ids=self.product_ids,
            category_id=self.category_id,
            store_codes=self.store_codes,
            skus=self.skus,
            category=self.category,
        )

    def product_conditions(self) -> list[ColumnElement[bool]]:
        """Conditions on Product, for listings that include SKUs without sales."""
        conds: list[ColumnElement[bool]] = []
        if self.product_ids is not None:
            conds.append(Product.id.in_(self.product_ids))
        if self.category_id is not None:
            conds.append(Product.category_id == self.category_id)
        return conds


def resolve_filter(
    db: Session,
    *,
    start: date | None,
    end: date | None,
    store_codes: list[str] | None,
    skus: list[str] | None,
    category: str | None,
) -> SalesFilter:
    store_codes = [c for c in (store_codes or []) if c]
    skus = [s for s in (skus or []) if s]

    store_ids = None
    if store_codes:
        found = dict(db.execute(select(Store.code, Store.id).where(Store.code.in_(store_codes))).all())
        unknown = sorted(set(store_codes) - set(found))
        if unknown:
            raise FilterError(f"Unknown store code(s): {', '.join(unknown)}")
        store_ids = tuple(sorted(found.values()))

    product_ids = None
    if skus:
        found = dict(db.execute(select(Product.sku, Product.id).where(Product.sku.in_(skus))).all())
        unknown = sorted(set(skus) - set(found))
        if unknown:
            raise FilterError(f"Unknown SKU(s): {', '.join(unknown)}")
        product_ids = tuple(sorted(found.values()))

    category_id = None
    if category:
        category_id = db.scalar(select(Category.id).where(func.lower(Category.name) == category.lower()))
        if category_id is None:
            raise FilterError(f"Unknown category: {category}")

    draft = SalesFilter(
        start=date.min, end=date.max, store_ids=store_ids, product_ids=product_ids,
        category_id=category_id, store_codes=tuple(store_codes), skus=tuple(skus), category=category,
    )
    if end is None:
        # Default: the latest day that has data for these filters (or yesterday if none).
        latest = db.scalar(select(func.max(SalesRecord.sales_date)).where(*draft.dimension_conditions()))
        end = latest or (date.today() - timedelta(days=1))
    if start is None:
        start = end - timedelta(days=DEFAULT_PERIOD_DAYS - 1)
    if start > end:
        raise FilterError("start must be on or before end")
    if (end - start).days + 1 > MAX_PERIOD_DAYS:
        raise FilterError(f"The period may be at most {MAX_PERIOD_DAYS} days")

    return SalesFilter(
        start=start, end=end, store_ids=store_ids, product_ids=product_ids, category_id=category_id,
        store_codes=tuple(store_codes), skus=tuple(skus), category=category,
    )


def data_scope(db: Session, f: SalesFilter) -> DataScope:
    """Which records an answer was computed from, and where they came from."""
    rows = db.execute(
        select(ImportBatch.is_synthetic, func.count(SalesRecord.id))
        .select_from(SalesRecord)
        .outerjoin(ImportBatch, SalesRecord.import_batch_id == ImportBatch.id)
        .where(*f.conditions())
        .group_by(ImportBatch.is_synthetic)
    ).all()
    synthetic = sum(n for flag, n in rows if flag is True)
    real = sum(n for flag, n in rows if flag is False)
    unknown = sum(n for flag, n in rows if flag is None)
    total = synthetic + real + unknown
    if total == 0:
        source = "none"
    elif synthetic == total:
        source = "synthetic"
    elif real == total:
        source = "real"
    else:
        source = "mixed"
    return DataScope(
        start=f.start,
        end=f.end,
        days=f.days,
        store_codes=list(f.store_codes),
        skus=list(f.skus),
        category=f.category,
        records=total,
        synthetic_records=synthetic,
        real_records=real,
        unknown_source_records=unknown,
        data_source=source,
    )
