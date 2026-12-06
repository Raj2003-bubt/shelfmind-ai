"""Small helpers for building import files in tests."""
import csv
import io

STORES_CSV = "store_code,store_name,city,region\nS1,Store One,Dhaka,Dhaka\nS2,Store Two,Sylhet,Sylhet\n"
SUPPLIERS_CSV = "supplier_code,supplier_name,lead_time_days,lead_time_std_days\nSUP1,Supplier One,5,1.5\n"
PRODUCTS_CSV = (
    "sku,product_name,category,supplier_code,unit_cost,unit_price\n"
    "A1,Milk 1L,Dairy,SUP1,80,95\n"
    "B2,Bread,Bakery,,45,60\n"
)


def csv_bytes(rows: list[dict], columns: list[str] | None = None) -> bytes:
    columns = columns or list(rows[0].keys())
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=columns, lineterminator="\n")
    writer.writeheader()
    writer.writerows(rows)
    return buf.getvalue().encode("utf-8")


def seed_master(session, run_import) -> None:
    """Load the two stores, one supplier and two products used by most tests."""
    for entity, text in (("stores", STORES_CSV), ("suppliers", SUPPLIERS_CSV), ("products", PRODUCTS_CSV)):
        batch = run_import(session, entity=entity, filename=f"{entity}.csv", content=text.encode())
        assert batch.status == "completed", (entity, batch.message)
