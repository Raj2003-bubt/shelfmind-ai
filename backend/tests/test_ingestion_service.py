"""Tests for the import pipeline: validation, duplicates, references and history."""
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.ingestion.service import DuplicatePolicy, run_import
from app.models import Category, ImportRowError, Product, SalesRecord, Store
from tests.helpers import PRODUCTS_CSV, STORES_CSV, csv_bytes, seed_master

YESTERDAY = (date.today() - timedelta(days=1)).isoformat()
TWO_DAYS_AGO = (date.today() - timedelta(days=2)).isoformat()


def _errors(db, batch):
    return db.scalars(
        select(ImportRowError).where(ImportRowError.batch_id == batch.id).order_by(ImportRowError.row_number)
    ).all()


def test_store_import_happy_path(db):
    batch = run_import(db, entity="stores", filename="stores.csv", content=STORES_CSV.encode())
    assert batch.status == "completed"
    assert (batch.rows_total, batch.rows_inserted, batch.rows_rejected) == (2, 2, 0)
    stores = db.scalars(select(Store).order_by(Store.code)).all()
    assert [s.code for s in stores] == ["S1", "S2"]
    assert all(s.is_active for s in stores)  # default applied to blank optional field
    assert stores[0].import_batch_id == batch.id


def test_products_create_categories_and_reject_unknown_supplier(db):
    run_import(db, entity="suppliers", filename="s.csv",
               content=b"supplier_code,supplier_name\nSUP1,Supplier One\n")
    content = PRODUCTS_CSV + "C3,Mystery,Ghost Category,NOPE,1,2\n"
    batch = run_import(db, entity="products", filename="p.csv", content=content.encode())

    assert batch.status == "completed_with_errors"
    assert (batch.rows_inserted, batch.rows_rejected) == (2, 1)
    errors = _errors(db, batch)
    assert [(e.row_number, e.column, e.error_code) for e in errors] == [(4, "supplier_code", "unknown_reference")]
    # The rejected row's category must not be created.
    assert sorted(db.scalars(select(Category.name)).all()) == ["Bakery", "Dairy"]
    milk = db.scalar(select(Product).where(Product.sku == "A1"))
    assert milk.unit_price == Decimal("95.00") and milk.supplier.code == "SUP1" and milk.category.name == "Dairy"


def test_sales_row_validation_errors(db):
    seed_master(db, run_import)
    future = (date.today() + timedelta(days=3)).isoformat()
    rows = [
        {"store_code": "S1", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "5", "revenue": "475", "on_promotion": "no"},
        {"store_code": "S1", "sku": "A1", "sales_date": "2026-13-01", "units_sold": "4", "revenue": "", "on_promotion": ""},
        {"store_code": "S9", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "2", "revenue": "", "on_promotion": ""},
        {"store_code": "S1", "sku": "ZZ", "sales_date": YESTERDAY, "units_sold": "2", "revenue": "", "on_promotion": ""},
        {"store_code": "S1", "sku": "B2", "sales_date": YESTERDAY, "units_sold": "-3", "revenue": "", "on_promotion": ""},
        {"store_code": "", "sku": "B2", "sales_date": YESTERDAY, "units_sold": "1", "revenue": "", "on_promotion": ""},
        {"store_code": "S1", "sku": "B2", "sales_date": TWO_DAYS_AGO, "units_sold": "1.5", "revenue": "", "on_promotion": "maybe"},
        {"store_code": "S2", "sku": "B2", "sales_date": future, "units_sold": "1", "revenue": "", "on_promotion": ""},
    ]
    batch = run_import(db, entity="sales", filename="sales.csv", content=csv_bytes(rows))

    assert batch.status == "completed_with_errors"
    assert batch.rows_total == 8
    assert batch.rows_inserted == 1
    assert batch.rows_rejected == 7
    found = {(e.row_number, e.column, e.error_code) for e in _errors(db, batch)}
    assert (3, "sales_date", "value_error") in found
    assert (4, "store_code", "unknown_reference") in found
    assert (5, "sku", "unknown_reference") in found
    assert (6, "units_sold", "greater_than_equal") in found
    assert (7, "store_code", "value_error") in found
    assert (8, "units_sold", "value_error") in found
    assert (8, "on_promotion", "value_error") in found
    assert (9, "sales_date", "value_error") in found
    saved = db.scalar(select(SalesRecord))
    assert (saved.units_sold, saved.revenue, saved.on_promotion) == (5, Decimal("475.00"), False)


def test_duplicate_rows_in_file_keep_first(db):
    seed_master(db, run_import)
    rows = [
        {"store_code": "S1", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "5"},
        {"store_code": "S1", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "9"},
    ]
    batch = run_import(db, entity="sales", filename="s.csv", content=csv_bytes(rows))
    assert batch.status == "completed_with_errors"
    assert (batch.rows_inserted, batch.rows_duplicate_in_file, batch.rows_rejected) == (1, 1, 0)
    assert db.scalar(select(SalesRecord.units_sold)) == 5
    assert _errors(db, batch)[0].error_code == "duplicate_in_file"


def test_identical_file_is_rejected_unless_allowed(db):
    seed_master(db, run_import)
    content = csv_bytes([{"store_code": "S1", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "5"}])
    first = run_import(db, entity="sales", filename="s.csv", content=content)
    second = run_import(db, entity="sales", filename="s-copy.csv", content=content)
    assert first.status == "completed"
    assert second.status == "failed"
    assert f"batch #{first.id}" in second.message

    third = run_import(db, entity="sales", filename="s.csv", content=content, allow_duplicate_file=True)
    assert third.status == "completed"
    assert (third.rows_inserted, third.rows_skipped_existing) == (0, 1)
    assert db.scalar(select(func.count()).select_from(SalesRecord)) == 1


def test_update_policy_overwrites_existing_rows(db):
    seed_master(db, run_import)
    row = {"store_code": "S1", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "5", "on_promotion": "false"}
    run_import(db, entity="sales", filename="a.csv", content=csv_bytes([row]))
    changed = {**row, "units_sold": "8", "on_promotion": "true"}
    batch = run_import(db, entity="sales", filename="b.csv", content=csv_bytes([changed]),
                       duplicate_policy=DuplicatePolicy.UPDATE)
    assert (batch.status, batch.rows_inserted, batch.rows_updated) == ("completed", 0, 1)
    db.expire_all()
    saved = db.scalar(select(SalesRecord))
    assert (saved.units_sold, saved.on_promotion, saved.import_batch_id) == (8, True, batch.id)


def test_update_keeps_stored_value_when_cell_is_blank(db):
    seed_master(db, run_import)
    content = b"sku,product_name,unit_price\nA1,Milk 1L (new pack),\n"
    batch = run_import(db, entity="products", filename="p2.csv", content=content,
                       duplicate_policy=DuplicatePolicy.UPDATE)
    assert (batch.status, batch.rows_updated) == ("completed", 1)
    db.expire_all()
    milk = db.scalar(select(Product).where(Product.sku == "A1"))
    assert milk.name == "Milk 1L (new pack)"
    assert milk.unit_price == Decimal("95.00")  # blank cell did not erase the price


def test_missing_required_column_fails_whole_file(db):
    batch = run_import(db, entity="stores", filename="s.csv", content=b"store_code,city\nS1,Dhaka\n")
    assert batch.status == "failed"
    assert "store_name" in batch.message
    errors = _errors(db, batch)
    assert [(e.row_number, e.error_code) for e in errors] == [(1, "missing_column")]
    assert db.scalar(select(func.count()).select_from(Store)) == 0


def test_header_aliases_are_mapped(db):
    seed_master(db, run_import)
    content = f"Store ID,SKU,Date,Qty,Promo,Notes\nS1,A1,{YESTERDAY},3,yes,hello\n".encode()
    batch = run_import(db, entity="sales", filename="pos-export.csv", content=content)
    assert batch.status == "completed", batch.message
    assert "Ignored unrecognised column(s): notes" in batch.message
    saved = db.scalar(select(SalesRecord))
    assert (saved.units_sold, saved.on_promotion) == (3, True)


def test_all_rows_invalid_marks_batch_failed(db):
    seed_master(db, run_import)
    rows = [{"store_code": "S9", "sku": "A1", "sales_date": YESTERDAY, "units_sold": "1"}]
    batch = run_import(db, entity="sales", filename="s.csv", content=csv_bytes(rows))
    assert batch.status == "failed"
    assert batch.message.startswith("No rows were accepted.")
    assert db.scalar(select(func.count()).select_from(SalesRecord)) == 0


def test_header_only_file_fails(db):
    batch = run_import(db, entity="stores", filename="s.csv", content=b"store_code,store_name\n")
    assert batch.status == "failed"
    assert "no data rows" in batch.message


def test_unsupported_file_type_is_recorded(db):
    batch = run_import(db, entity="stores", filename="stores.json", content=b"{}")
    assert batch.status == "failed"
    assert "Unsupported file type" in batch.message


def test_inventory_import_and_on_order_default(db):
    seed_master(db, run_import)
    content = f"store_code,sku,snapshot_date,on_hand,on_order\nS1,A1,{YESTERDAY},40,\nS2,B2,{YESTERDAY},-1,0\n".encode()
    batch = run_import(db, entity="inventory", filename="inv.csv", content=content)
    assert (batch.status, batch.rows_inserted, batch.rows_rejected) == ("completed_with_errors", 1, 1)
    from app.models import InventorySnapshot

    snap = db.scalar(select(InventorySnapshot))
    assert (snap.on_hand, snap.on_order) == (40, 0)


def test_synthetic_flag_is_stored(db):
    batch = run_import(db, entity="stores", filename="s.csv", content=STORES_CSV.encode(), is_synthetic=True)
    assert batch.is_synthetic is True
