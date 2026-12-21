"""API tests for inventory plans, on the small generated dataset of test_api_forecast."""
import math
from datetime import timedelta
from statistics import NormalDist

import pytest

from tests.helpers import csv_bytes
from tests.test_api_forecast import END, seed

MODELS = ["seasonal_naive", "moving_average"]


def import_inventory(client, rows, synthetic=True):
    r = client.post(
        "/api/v1/imports/inventory",
        params={"is_synthetic": str(synthetic).lower()},
        files={"file": ("inventory.csv", csv_bytes(rows), "text/csv")},
    )
    assert r.json()["status"] == "completed", r.json()


def forecast(client):
    r = client.post("/api/v1/forecast/runs", json={"horizon_days": 14, "backtest_folds": 2, "models": MODELS})
    assert r.status_code == 201, r.text
    return r.json()["id"]


@pytest.fixture
def setup(client):
    seed(client)
    import_inventory(
        client,
        [
            {"store_code": "S1", "sku": "A1", "snapshot_date": END.isoformat(), "on_hand": 0, "on_order": 0},
            {"store_code": "S1", "sku": "B2", "snapshot_date": (END - timedelta(days=3)).isoformat(), "on_hand": 100, "on_order": 5},
            {"store_code": "S2", "sku": "A1", "snapshot_date": END.isoformat(), "on_hand": 5000, "on_order": 0},
            # S2/B2 has no snapshot
        ],
    )
    return forecast(client)


def items_by_key(client, plan_id):
    items = client.get(f"/api/v1/inventory/plans/{plan_id}/items", params={"limit": 500}).json()["items"]
    return {(i["store_code"], i["sku"]): i for i in items}


def test_plan_end_to_end(client, setup):
    r = client.post("/api/v1/inventory/plans", json={})
    assert r.status_code == 201, r.text
    plan = r.json()
    assert plan["forecast_run_id"] == setup and plan["as_of"] == END.isoformat()
    assert plan["item_count"] == 4
    assert plan["data_source"] == "synthetic" and plan["inventory_data_source"] == "synthetic"
    assert plan["snapshot_date_max"] == END.isoformat()
    assert plan["snapshot_date_min"] == (END - timedelta(days=3)).isoformat()
    assert any("synthetic" in n for n in plan["notes"])
    assert sum(plan["status_counts"].values()) == 4
    assert {g["key"] for g in plan["by_store"]} == {"S1", "S2"}
    assert sum(g["items"] for g in plan["by_abc"]) == 4

    items = items_by_key(client, plan["id"])
    assert items[("S1", "A1")]["status"] == "stockout"
    assert items[("S2", "A1")]["status"] == "overstock"
    assert items[("S2", "B2")]["status"] == "no_snapshot"
    assert items[("S2", "B2")]["recommended_order_qty"] == 0 and items[("S2", "B2")]["on_hand"] is None

    # Totals equal the sum of the items
    assert plan["recommended_order_units"] == sum(i["recommended_order_qty"] for i in items.values())
    values = [i["inventory_value"] for i in items.values() if i["inventory_value"] is not None]
    assert plan["inventory_value"] == pytest.approx(sum(values), abs=0.01)

    # History
    plans = client.get("/api/v1/inventory/plans").json()
    assert plans["total"] == 1 and plans["items"][0]["id"] == plan["id"]
    assert client.get(f"/api/v1/inventory/plans/{plan['id']}").json()["by_store"] == plan["by_store"]


def test_item_matches_hand_calculation(client, setup):
    plan = client.post("/api/v1/inventory/plans", json={"review_period_days": 7}).json()
    item = items_by_key(client, plan["id"])[("S1", "A1")]

    # Inputs come from the supplier (SUP1: 5 days, sd 1.5) and the forecast run
    assert (item["lead_time_days"], item["lead_time_std_days"], item["supplier_code"]) == (5, 1.5, "SUP1")
    assert item["unit_cost"] == 80
    detail = client.get(f"/api/v1/forecast/runs/{setup}/series/{item['forecast_series_id']}").json()
    f = [p["forecast"] for p in detail["forecast"]]
    sigma = next(s["rmse"] for s in detail["scores"] if s["selected"])

    L, P = 5, 12
    d_lead, d_prot = sum(f[:L]), sum(f[:P])
    d = d_prot / P
    z = NormalDist().inv_cdf(item["service_level"])
    ss_l = z * math.sqrt(L * sigma**2 + d**2 * 1.5**2)
    ss_p = z * math.sqrt(P * sigma**2 + d**2 * 1.5**2)
    assert item["demand_lead_time"] == pytest.approx(d_lead, abs=0.01)
    assert item["error_std"] == pytest.approx(sigma, abs=0.001)
    assert item["reorder_point"] == pytest.approx(d_lead + ss_l, abs=0.01)
    assert item["order_up_to"] == pytest.approx(d_prot + ss_p, abs=0.01)
    assert item["recommended_order_qty"] == math.ceil(d_prot + ss_p)  # stock 0, nothing on order
    assert item["recommended_order_value"] == pytest.approx(item["recommended_order_qty"] * 80)
    assert item["days_of_cover"] == 0


def test_on_hand_is_estimated_from_sales_since_snapshot(client, setup):
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    item = items_by_key(client, plan["id"])[("S1", "B2")]
    sold = item["sales_since_snapshot"]
    assert item["snapshot_on_hand"] == 100 and sold > 0
    assert item["on_hand"] == max(0, 100 - sold)
    assert item["inventory_position"] == item["on_hand"] + 5
    assert "on_hand_estimated" in item["flags"]
    # B2 has no supplier: default lead time is used and flagged
    assert item["lead_time_days"] == 7 and "lead_time_assumed" in item["flags"]
    assert "lead_time_variability_unknown" in item["flags"]


def test_higher_service_levels_raise_order_up_to(client, setup):
    low = client.post("/api/v1/inventory/plans", json={"service_levels": {"A": 0.8, "B": 0.8, "C": 0.8}}).json()
    high = client.post("/api/v1/inventory/plans", json={"service_levels": {"A": 0.99, "B": 0.99, "C": 0.99}}).json()
    lo, hi = items_by_key(client, low["id"]), items_by_key(client, high["id"])
    for key in lo:
        assert hi[key]["safety_stock"] >= lo[key]["safety_stock"]
        assert hi[key]["order_up_to"] >= lo[key]["order_up_to"]


def test_item_filters_sorting_and_detail(client, setup):
    pid = client.post("/api/v1/inventory/plans", json={}).json()["id"]
    url = f"/api/v1/inventory/plans/{pid}/items"
    urgent = client.get(url).json()["items"]
    assert urgent[0]["status"] == "stockout" and urgent[-1]["status"] == "no_snapshot"

    only = client.get(url, params={"status": ["overstock", "stockout"]}).json()
    assert only["total"] == 2 and {i["status"] for i in only["items"]} == {"overstock", "stockout"}
    assert client.get(url, params={"store": "S2"}).json()["total"] == 2
    assert client.get(url, params={"search": "bread"}).json()["total"] == 2
    by_excess = client.get(url, params={"sort": "excess_value"}).json()["items"]
    assert (by_excess[0]["store_code"], by_excess[0]["sku"]) == ("S2", "A1")

    one = urgent[0]
    assert client.get(f"{url}/{one['id']}").json() == one
    assert client.get(f"{url}/999999").status_code == 404


def test_plan_errors(client):
    assert client.post("/api/v1/inventory/plans", json={}).status_code == 422  # no forecast run yet
    assert client.post("/api/v1/inventory/plans", json={"forecast_run_id": 99}).status_code == 404
    assert client.get("/api/v1/inventory/plans/99").status_code == 404
    assert client.get("/api/v1/inventory/plans/99/items").status_code == 404
    bad = client.post("/api/v1/inventory/plans", json={"service_levels": {"A": 1.0}})
    assert bad.status_code == 422


def test_plan_without_snapshots_reports_no_snapshot(client):
    seed(client)
    forecast(client)
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    assert plan["status_counts"]["no_snapshot"] == 4
    assert plan["inventory_data_source"] == "none" and plan["message"]


FIGURES = [
    "safety_stock_lead_time", "safety_stock", "reorder_point", "order_up_to", "recommended_order_qty",
    "recommended_order_value", "days_of_cover", "status", "avg_daily_forecast", "error_std",
]


def test_what_if_without_changes_reproduces_the_plan(client, setup):
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    for item in items_by_key(client, plan["id"]).values():
        r = client.get(f"/api/v1/inventory/plans/{plan['id']}/items/{item['id']}/what-if")
        assert r.status_code == 200, r.text
        body = r.json()
        for key in FIGURES:
            assert body["what_if"][key] == pytest.approx(body["plan"][key], abs=0.01), (item["sku"], key)
            assert body["plan"][key] == pytest.approx(item[key], abs=0.01)


def test_what_if_responds_to_service_level_and_lead_time(client, setup):
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    item = items_by_key(client, plan["id"])[("S1", "A1")]
    url = f"/api/v1/inventory/plans/{plan['id']}/items/{item['id']}/what-if"

    low = client.get(url, params={"service_level": 0.8}).json()["what_if"]
    high = client.get(url, params={"service_level": 0.99}).json()["what_if"]
    assert high["safety_stock"] > low["safety_stock"] and high["reorder_point"] > low["reorder_point"]
    # Safety stock scales with z when nothing else changes.
    z = NormalDist().inv_cdf
    assert high["safety_stock"] / low["safety_stock"] == pytest.approx(z(0.99) / z(0.8), rel=0.01)

    longer = client.get(url, params={"lead_time_days": item["lead_time_days"] + 7}).json()["what_if"]
    assert longer["reorder_point"] > item["reorder_point"] and longer["lead_time_days"] == item["lead_time_days"] + 7
    # Nothing is saved.
    assert client.get(f"/api/v1/inventory/plans/{plan['id']}/items/{item['id']}").json()["reorder_point"] == item["reorder_point"]


def test_what_if_validation_and_unknown_items(client, setup):
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    item = next(iter(items_by_key(client, plan["id"]).values()))
    url = f"/api/v1/inventory/plans/{plan['id']}/items/{item['id']}/what-if"
    assert client.get(url, params={"service_level": 1.0}).status_code == 422
    assert client.get(url, params={"review_period_days": 0}).status_code == 422
    assert client.get(f"/api/v1/inventory/plans/{plan['id']}/items/999999/what-if").status_code == 404
    other = client.post("/api/v1/inventory/plans", json={}).json()
    assert client.get(f"/api/v1/inventory/plans/{other['id']}/items/{item['id']}/what-if").status_code == 404


def test_order_list_csv(client, setup):
    import csv
    import io

    plan = client.post("/api/v1/inventory/plans", json={}).json()
    r = client.get(f"/api/v1/inventory/plans/{plan['id']}/orders.csv")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert f"shelfmind-orders-plan-{plan['id']}-" in r.headers["content-disposition"]
    text = r.content.decode("utf-8")
    assert text.startswith("\ufeff")
    rows = list(csv.DictReader(io.StringIO(text.lstrip("\ufeff"))))
    ordering = [i for i in items_by_key(client, plan["id"]).values() if i["recommended_order_qty"] > 0]
    assert len(rows) == len(ordering) > 0
    assert sum(int(r["order_qty"]) for r in rows) == plan["recommended_order_units"]
    assert {r["data_source"] for r in rows} == {"synthetic"}
    assert client.get("/api/v1/inventory/plans/999/orders.csv").status_code == 404


def test_csv_cells_cannot_become_formulas():
    from app.csv_export import _cell

    assert _cell("=SUM(A1)") == "'=SUM(A1)" and _cell("+1") == "'+1" and _cell("@x") == "'@x"
    assert _cell("Rice 5kg") == "Rice 5kg" and _cell(-3) == -3 and _cell(None) == "" and _cell(True) == "yes"
