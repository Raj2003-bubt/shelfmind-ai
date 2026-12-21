"""API tests for forecast runs, using a small generated dataset (2 stores x 2 SKUs)."""
from datetime import date, timedelta

import numpy as np
import pytest

from tests.helpers import PRODUCTS_CSV, STORES_CSV, SUPPLIERS_CSV, csv_bytes

END = date(2026, 6, 28)  # a Sunday
DAYS = 120
MISSING = ("S1", "A1", END - timedelta(days=10))  # one store-day absent from the export
WEEKDAY = [0.9, 0.9, 1.0, 1.0, 1.2, 1.4, 1.1]


def sales_csv(days: int = DAYS) -> bytes:
    rng = np.random.default_rng(7)
    rows = []
    start = END - timedelta(days=days - 1)
    for store, level in (("S1", 20), ("S2", 8)):
        for sku, factor in (("A1", 1.0), ("B2", 0.3)):
            for i in range(days):
                d = start + timedelta(days=i)
                if (store, sku, d) == MISSING:
                    continue
                units = rng.poisson(level * factor * WEEKDAY[d.weekday()])
                rows.append({"store_code": store, "sku": sku, "sales_date": d.isoformat(), "units_sold": units})
    return csv_bytes(rows)


def seed(client, *, days: int = DAYS, synthetic: bool = True):
    for entity, content in (
        ("stores", STORES_CSV.encode()),
        ("suppliers", SUPPLIERS_CSV.encode()),
        ("products", PRODUCTS_CSV.encode()),
        ("sales", sales_csv(days)),
    ):
        r = client.post(
            f"/api/v1/imports/{entity}",
            params={"is_synthetic": str(synthetic).lower()},
            files={"file": (f"{entity}.csv", content, "text/csv")},
        )
        assert r.json()["status"] == "completed", r.json()


def run(client, **body):
    r = client.post("/api/v1/forecast/runs", json={"horizon_days": 14, "backtest_folds": 2, **body})
    return r


def test_models_endpoint_lists_every_model(client):
    keys = [m["key"] for m in client.get("/api/v1/forecast/models").json()]
    assert keys == [
        "naive", "seasonal_naive", "moving_average", "seasonal_moving_average",
        "holt_winters", "croston_sba", "gradient_boosting",
    ]


def test_forecast_run_end_to_end(client):
    seed(client)
    r = run(client)
    assert r.status_code == 201, r.text
    d = r.json()
    assert d["status"] == "completed" and d["series_count"] == 4 and d["backtest_folds"] == 2
    assert (d["history_end"], d["forecast_start"], d["forecast_end"]) == ("2026-06-28", "2026-06-29", "2026-07-12")
    assert d["history_start"] == (END - timedelta(days=DAYS - 1)).isoformat()
    assert d["data_source"] == "synthetic" and d["records"] == 4 * DAYS - 1
    assert d["gbm_trained"] is True
    assert any("synthetic" in n for n in d["notes"])

    board = {row["model"]: row for row in d["leaderboard"]}
    assert len(board) == 7 and all(row["series_evaluated"] == 4 for row in board.values())
    assert sum(row["series_selected"] for row in board.values()) == 4
    assert board["seasonal_naive"]["skill_vs_seasonal_naive"] == 0
    assert d["selected_accuracy"]["series_evaluated"] == 4
    assert 0 <= d["interval_coverage"] <= 1

    # History
    runs = client.get("/api/v1/forecast/runs").json()
    assert runs["total"] == 1 and runs["items"][0]["id"] == d["id"]
    assert client.get(f"/api/v1/forecast/runs/{d['id']}").json()["leaderboard"] == d["leaderboard"]

    # Series list: sorted by forecast total, filterable
    series = client.get(f"/api/v1/forecast/runs/{d['id']}/series").json()
    assert series["total"] == 4
    totals = [s["forecast_total"] for s in series["items"]]
    assert totals == sorted(totals, reverse=True)
    assert series["items"][0]["store_code"] == "S1" and series["items"][0]["sku"] == "A1"
    assert sum(totals) == pytest.approx(d["forecast_total_units"], abs=0.05)
    s2 = client.get(f"/api/v1/forecast/runs/{d['id']}/series", params={"store": "S2"}).json()
    assert {s["store_code"] for s in s2["items"]} == {"S2"} and s2["total"] == 2

    # Series detail: history shows the missing day as null, forecast has an interval
    sid = series["items"][0]["id"]
    det = client.get(f"/api/v1/forecast/runs/{d['id']}/series/{sid}").json()
    assert len(det["history"]) == 56 and len(det["forecast"]) == 14
    missing = next(h for h in det["history"] if h["date"] == MISSING[2].isoformat())
    assert missing["units"] is None
    assert all(p["lower"] <= p["forecast"] <= p["upper"] for p in det["forecast"])
    assert sum(sc["selected"] for sc in det["scores"]) == 1
    assert sum(p["forecast"] for p in det["forecast"]) == pytest.approx(det["series"]["forecast_total"], abs=0.01)

    # Totals add up the series forecasts
    tot = client.get(f"/api/v1/forecast/runs/{d['id']}/totals").json()
    assert len(tot["forecast"]) == 14
    assert sum(p["units"] for p in tot["forecast"]) == pytest.approx(d["forecast_total_units"], abs=0.1)
    assert tot["history"][-1]["date"] == "2026-06-28" and tot["history"][-1]["units"] > 0

    # CSV download: one row per series and day, adding up to the run total
    csv_r = client.get(f"/api/v1/forecast/runs/{d['id']}/forecast.csv")
    assert csv_r.status_code == 200 and csv_r.headers["content-type"].startswith("text/csv")
    import csv as _csv
    import io as _io

    rows = list(_csv.DictReader(_io.StringIO(csv_r.content.decode("utf-8").lstrip("\ufeff"))))
    assert len(rows) == 4 * 14 and rows[0]["store_code"] == "S1" and rows[0]["date"] == "2026-06-29"
    assert sum(float(r["forecast_units"]) for r in rows) == pytest.approx(d["forecast_total_units"], abs=0.5)
    assert {r["data_source"] for r in rows} == {"synthetic"}
    assert client.get("/api/v1/forecast/runs/999/forecast.csv").status_code == 404


def test_real_data_run_has_no_synthetic_note(client):
    seed(client, synthetic=False)
    d = run(client, models=["seasonal_naive", "holt_winters"]).json()
    assert d["data_source"] == "real" and d["gbm_trained"] is None
    assert not any("synthetic" in n for n in d["notes"])
    assert [row["model"] for row in d["leaderboard"]] == ["seasonal_naive", "holt_winters"]


def test_filters_limit_the_series(client):
    seed(client)
    d = run(client, store_codes=["S2"], skus=["A1"], models=["seasonal_naive"]).json()
    assert d["series_count"] == 1 and d["filters"]["store_codes"] == ["S2"]


@pytest.mark.parametrize(
    "body, message",
    [
        ({"store_codes": ["S9"]}, "Unknown store code"),
        ({"category": "Toys"}, "Unknown category"),
        ({"models": ["prophet"]}, "Unknown model"),
        ({"horizon_days": 5}, "greater than or equal"),
        ({"backtest_folds": 0}, "greater than or equal"),
    ],
)
def test_invalid_requests_are_422(client, body, message):
    seed(client)
    r = run(client, **body)
    assert r.status_code == 422 and message in r.text


def test_too_little_history_is_422(client):
    seed(client, days=30)
    r = run(client)
    assert r.status_code == 422 and "At least 56 days" in r.json()["detail"]
    assert client.get("/api/v1/forecast/runs").json()["total"] == 0


def test_empty_database_is_422(client):
    r = run(client)
    assert r.status_code == 422 and "No sales records" in r.json()["detail"]


def test_unknown_run_and_series_are_404(client):
    assert client.get("/api/v1/forecast/runs/999").status_code == 404
    seed(client)
    rid = run(client, models=["naive"]).json()["id"]
    assert client.get(f"/api/v1/forecast/runs/{rid}/series/99999").status_code == 404
