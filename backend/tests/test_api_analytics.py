"""
API tests for sales analytics, using a tiny dataset whose expected results were
worked out by hand (see the comments next to each assertion).

Sales (period 2026-03-02 Mon .. 2026-03-15 Sun, 14 days):
  S1 A1 03-02 10u 100    S1 A1 03-03 20u 200 (promo)   S1 A1 03-09 5u 50
  S2 A1 03-02  4u  40
  S1 B2 03-02  1u   5    S1 B2 03-10 0u 0
Totals: 40 units, 395 revenue, 6 records, data on 4 days.
"""
import pytest

from tests.helpers import PRODUCTS_CSV, STORES_CSV, SUPPLIERS_CSV

SALES_CSV = (
    "store_code,sku,sales_date,units_sold,revenue,on_promotion\n"
    "S1,A1,2026-03-02,10,100,false\n"
    "S1,A1,2026-03-03,20,200,true\n"
    "S1,A1,2026-03-09,5,50,false\n"
    "S2,A1,2026-03-02,4,40,false\n"
    "S1,B2,2026-03-02,1,5,false\n"
    "S1,B2,2026-03-10,0,0,false\n"
)
PERIOD = {"start": "2026-03-02", "end": "2026-03-15"}


@pytest.fixture
def seeded(client):
    for entity, text in (
        ("stores", STORES_CSV), ("suppliers", SUPPLIERS_CSV), ("products", PRODUCTS_CSV), ("sales", SALES_CSV)
    ):
        r = client.post(f"/api/v1/imports/{entity}", files={"file": (f"{entity}.csv", text.encode(), "text/csv")})
        assert r.json()["status"] == "completed", r.json()
    return client


def get(client, path, **params):
    r = client.get(f"/api/v1/analytics/sales/{path}", params={**PERIOD, **params})
    assert r.status_code == 200, r.text
    return r.json()


def test_summary(seeded):
    s = get(seeded, "summary")
    cur = s["current"]
    assert (cur["units"], cur["revenue"], cur["records"]) == (40, 395.0, 6)
    assert (cur["active_skus"], cur["active_stores"], cur["days_with_data"]) == (2, 2, 4)
    assert cur["avg_daily_units"] == 2.86  # 40 / 14
    assert cur["promo_unit_share"] == 0.5  # 20 / 40
    assert s["previous"]["records"] == 0 and s["units_change_pct"] is None
    scope = s["scope"]
    assert (scope["records"], scope["days"], scope["data_source"]) == (6, 14, "real")


def test_summary_previous_period_comparison(seeded):
    # 03-09..03-15 vs 03-02..03-08: 5 units vs 35 units
    s = get(seeded, "summary", start="2026-03-09", end="2026-03-15")
    assert s["previous"]["start"] == "2026-03-02" and s["previous"]["units"] == 35
    assert s["units_change_pct"] == pytest.approx((5 - 35) / 35 * 100, abs=0.01)


def test_timeseries_day_and_week(seeded):
    day = get(seeded, "timeseries", granularity="day", ma_window=2)
    assert len(day["points"]) == 14
    first, second, third = day["points"][:3]
    assert (first["units"], first["promo_units"]) == (15, 0)
    assert (second["units"], second["promo_units"]) == (20, 20)
    assert third["units"] is None and third["days_with_data"] == 0  # no records on 03-04
    assert second["sma"] == 17.5  # (15 + 20) / 2
    assert third["sma"] == 20  # window [20, missing]

    week = get(seeded, "timeseries", granularity="week")
    assert [(p["period_start"], p["units"], p["days_with_data"], p["is_partial"]) for p in week["points"]] == [
        ("2026-03-02", 35, 2, False),
        ("2026-03-09", 5, 2, False),
    ]


def test_timeseries_month_marks_partial_buckets(seeded):
    month = get(seeded, "timeseries", granularity="month")
    (only,) = month["points"]
    assert only["period_start"] == "2026-03-01" and only["is_partial"] is True and only["days_in_period"] == 14


def test_by_product_abc_and_shares(seeded):
    rep = get(seeded, "by-product")
    items = {i["sku"]: i for i in rep["items"]}
    assert [i["sku"] for i in rep["items"]] == ["A1", "B2"]
    a1, b2 = items["A1"], items["B2"]
    assert (a1["units"], a1["revenue"], a1["abc_class"]) == (39, 390.0, "A")
    assert (b2["units"], b2["revenue"], b2["abc_class"]) == (1, 5.0, "C")  # cum share before = 0.987
    assert a1["revenue_share"] == round(390 / 395, 4)
    assert a1["days_with_sales"] == 3 and a1["days_observed"] == 3
    assert b2["days_with_sales"] == 1 and b2["days_observed"] == 2
    assert (a1["first_sale"], a1["last_sale"]) == ("2026-03-02", "2026-03-09")
    assert a1["velocity_class"] == "unclassified"  # fewer than 3 selling SKUs
    assert a1["trend_direction"] == "insufficient_data"
    summary = {c["abc_class"]: c for c in rep["abc_summary"]}
    assert (summary["A"]["skus"], summary["C"]["skus"]) == (1, 1)


def test_by_product_units_metric_and_filters(seeded):
    rep = get(seeded, "by-product", abc_metric="units", abc_class="A")
    assert [i["sku"] for i in rep["items"]] == ["A1"]
    assert rep["total"] == 1


def test_by_store_and_category(seeded):
    stores = {g["key"]: g for g in get(seeded, "by-store")["items"]}
    assert (stores["S1"]["units"], stores["S1"]["revenue"], stores["S1"]["skus_sold"]) == (36, 355.0, 2)
    assert (stores["S2"]["units"], stores["S2"]["revenue"]) == (4, 40.0)
    cats = {g["key"]: g for g in get(seeded, "by-category")["items"]}
    assert (cats["Dairy"]["units"], cats["Bakery"]["units"]) == (39, 1)


def test_seasonality(seeded):
    rep = get(seeded, "seasonality")
    assert rep["overall_avg_daily_units"] == 10  # 40 units / 4 days with data
    mon, tue = rep["weekday"][0], rep["weekday"][1]
    assert (mon["days_observed"], mon["avg_daily_units"], mon["index"]) == (2, 10, 1.0)  # (15 + 5) / 2
    assert (tue["days_observed"], tue["avg_daily_units"]) == (2, 10)  # (20 + 0) / 2
    assert rep["weekday"][2]["avg_daily_units"] is None
    promo = rep["promotion"]
    assert (promo["promo_records"], promo["avg_units_promo"]) == (1, 20)
    assert (promo["non_promo_records"], promo["avg_units_non_promo"]) == (5, 4)
    assert promo["uplift_ratio"] == 5
    assert "1 of 12" in rep["month_coverage_note"]


def test_filters_store_sku_category(seeded):
    assert get(seeded, "summary", store="S2")["current"]["units"] == 4
    assert get(seeded, "summary", sku="B2")["current"]["units"] == 1
    assert get(seeded, "summary", category="dairy")["current"]["units"] == 39
    both = get(seeded, "summary", store=["S1", "S2"], sku="A1")
    assert both["current"]["units"] == 39
    assert both["scope"]["store_codes"] == ["S1", "S2"]


def test_default_period_ends_at_latest_data(seeded):
    r = seeded.get("/api/v1/analytics/sales/summary").json()
    assert r["scope"]["end"] == "2026-03-10" and r["scope"]["days"] == 90


@pytest.mark.parametrize(
    "params, message",
    [
        ({"store": "S9"}, "Unknown store code"),
        ({"sku": "NOPE"}, "Unknown SKU"),
        ({"category": "Toys"}, "Unknown category"),
        ({"start": "2026-03-10", "end": "2026-03-01"}, "start must be"),
        ({"start": "2020-01-01", "end": "2026-03-01"}, "at most"),
    ],
)
def test_invalid_filters_are_422(seeded, params, message):
    r = seeded.get("/api/v1/analytics/sales/summary", params=params)
    assert r.status_code == 422 and message in r.json()["detail"]


def test_empty_database_returns_empty_reports(client):
    s = client.get("/api/v1/analytics/sales/summary").json()
    assert s["current"]["units"] == 0 and s["scope"]["data_source"] == "none"
    assert client.get("/api/v1/analytics/sales/by-product").json()["items"] == []
    assert client.get("/api/v1/analytics/sales/seasonality").json()["overall_avg_daily_units"] is None


def test_synthetic_source_is_reported(client):
    for entity, text in (("stores", STORES_CSV), ("suppliers", SUPPLIERS_CSV), ("products", PRODUCTS_CSV), ("sales", SALES_CSV)):
        client.post(f"/api/v1/imports/{entity}", params={"is_synthetic": "true"},
                    files={"file": (f"{entity}.csv", text.encode(), "text/csv")})
    scope = client.get("/api/v1/analytics/sales/summary", params=PERIOD).json()["scope"]
    assert (scope["data_source"], scope["synthetic_records"]) == ("synthetic", 6)
