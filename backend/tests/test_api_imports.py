"""API tests for ingestion, import history and master-data endpoints."""
from datetime import date, timedelta

from app.core.config import get_settings
from tests.helpers import PRODUCTS_CSV, STORES_CSV, SUPPLIERS_CSV

YESTERDAY = (date.today() - timedelta(days=1)).isoformat()


def _upload(client, entity, content, filename=None, **params):
    return client.post(
        f"/api/v1/imports/{entity}",
        params=params,
        files={"file": (filename or f"{entity}.csv", content, "text/csv")},
    )


def _seed(client, **params):
    for entity, text in (("stores", STORES_CSV), ("suppliers", SUPPLIERS_CSV), ("products", PRODUCTS_CSV)):
        r = _upload(client, entity, text.encode(), **params)
        assert r.status_code == 201 and r.json()["status"] == "completed", r.json()


def test_entities_endpoint_lists_columns(client):
    r = client.get("/api/v1/imports/entities")
    assert r.status_code == 200
    sales = next(e for e in r.json() if e["entity"] == "sales")
    assert sales["required"] == ["store_code", "sku", "sales_date", "units_sold"]
    assert sales["natural_key"] == ["store_code", "sku", "sales_date"]


def test_upload_and_history_flow(client):
    _seed(client)
    content = f"store_code,sku,sales_date,units_sold\nS1,A1,{YESTERDAY},4\nS1,A1,bad-date,1\n".encode()
    r = _upload(client, "sales", content)
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "completed_with_errors"
    assert body["rows_inserted"] == 1 and body["error_count"] == 1
    assert body["errors_preview"][0]["column"] == "sales_date"
    batch_id = body["id"]

    history = client.get("/api/v1/imports", params={"entity": "sales"}).json()
    assert history["total"] == 1 and history["items"][0]["id"] == batch_id

    assert client.get(f"/api/v1/imports/{batch_id}").json()["id"] == batch_id
    errors = client.get(f"/api/v1/imports/{batch_id}/errors").json()
    assert errors["total"] == 1 and errors["items"][0]["row_number"] == 3


def test_unknown_entity_and_batch(client):
    assert _upload(client, "customers", b"a\n1\n").status_code == 404
    assert client.get("/api/v1/imports/999").status_code == 404
    assert client.get("/api/v1/imports/999/errors").status_code == 404


def test_invalid_duplicate_policy_is_422(client):
    assert _upload(client, "stores", STORES_CSV.encode(), duplicate_policy="merge").status_code == 422


def test_file_too_large_is_413(client, monkeypatch):
    monkeypatch.setattr(get_settings(), "max_upload_bytes", 10)
    r = _upload(client, "stores", STORES_CSV.encode())
    assert r.status_code == 413


def test_master_data_listing_and_search(client):
    _seed(client)
    stores = client.get("/api/v1/stores", params={"search": "two"}).json()
    assert stores["total"] == 1 and stores["items"][0]["code"] == "S2"

    products = client.get("/api/v1/products").json()
    assert [p["sku"] for p in products["items"]] == ["A1", "B2"]
    assert products["items"][0]["category"] == "Dairy"
    assert products["items"][0]["supplier_code"] == "SUP1"

    dairy = client.get("/api/v1/products", params={"category": "dairy"}).json()
    assert dairy["total"] == 1
    # LIKE wildcards in the search term are treated literally.
    assert client.get("/api/v1/products", params={"search": "%"}).json()["total"] == 0

    suppliers = client.get("/api/v1/suppliers").json()
    assert suppliers["items"][0]["lead_time_days"] == 5

    categories = client.get("/api/v1/categories").json()
    assert [(c["name"], c["products"]) for c in categories] == [("Bakery", 1), ("Dairy", 1)]


def test_data_summary_separates_synthetic_and_real(client):
    empty = client.get("/api/v1/data/summary").json()
    assert empty["sales_records"] == 0
    assert empty["contains_synthetic_data"] is False and empty["contains_real_data"] is False

    _seed(client, is_synthetic="true")
    content = f"store_code,sku,sales_date,units_sold\nS1,A1,{YESTERDAY},4\n".encode()
    _upload(client, "sales", content, is_synthetic="true")
    summary = client.get("/api/v1/data/summary").json()
    assert summary["sales_records"] == 1 and summary["products"] == 2
    assert summary["sales_date_min"] == YESTERDAY
    assert summary["contains_synthetic_data"] is True
    assert summary["contains_real_data"] is False


def test_db_health(client):
    r = client.get("/health/db")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"
