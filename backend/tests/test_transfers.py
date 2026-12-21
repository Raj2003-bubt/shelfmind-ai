"""Stock transfer matching (unit) and the transfers / overview endpoints (API)."""
from app.transfers.engine import Position, match, surplus
from tests.test_api_inventory import forecast, import_inventory, items_by_key
from tests.test_api_forecast import END, seed


def pos(i, store, status, on_hand, S, order=0, region="R1", cover=None, sku="A", rop=0.0):
    return Position(
        item_id=i, store=store, region=region, sku=sku, status=status, on_hand=on_hand,
        inventory_position=on_hand, order_up_to=S, reorder_point=rop, recommended_order_qty=order,
        avg_daily_forecast=2.0, days_of_cover=cover, unit_cost=10.0,
    )


def test_surplus_keeps_donor_at_order_up_to():
    assert surplus(pos(1, "S1", "healthy", 50, 30.4)) == 19
    assert surplus(pos(1, "S1", "order_due", 20, 30)) == 0
    p = pos(1, "S1", "healthy", 50, 30)
    p.inventory_position = 35  # stock already promised elsewhere: limited by position
    assert surplus(p) == 5
    assert surplus(pos(1, "S1", "no_snapshot", None, 30)) == 0


def test_match_serves_most_urgent_first_and_prefers_same_region():
    items = [
        pos(1, "D1", "overstock", 100, 40, region="R2"),  # surplus 60, other region
        pos(2, "D2", "healthy", 50, 40, region="R1"),  # surplus 10, same region
        pos(3, "R1", "order_due", 30, 50, order=20, region="R1", cover=15),
        pos(4, "R2", "stockout", 0, 50, order=50, region="R1", cover=0, rop=20),
    ]
    transfers, receipts = match(items)
    first = [t for t in transfers if t.to_item.store == "R2"]
    # The stockout is served first: 10 from the same-region donor, then 40 from the larger one
    assert [(t.from_item.store, t.units, t.same_region) for t in first] == [("D2", 10, True), ("D1", 40, False)]
    rest = [t for t in transfers if t.to_item.store == "R1"]
    assert [(t.from_item.store, t.units) for t in rest] == [("D1", 20)]
    by_store = {r.item.store: r for r in receipts}
    assert by_store["R2"].received == 50 and by_store["R2"].remaining_order == 0 and by_store["R2"].resolves_urgency
    assert sum(t.units for t in transfers if t.from_item.store == "D1") == 60  # never more than its surplus


def test_routine_top_ups_only_take_idle_stock():
    items = [pos(1, "D", "healthy", 60, 40), pos(2, "R", "order_due", 20, 40, order=20, cover=10)]
    assert match(items)[0] == []
    items[0].status = "overstock"
    assert [t.units for t in match(items)[0]] == [20]


def test_match_skips_tiny_moves_and_other_skus():
    items = [pos(1, "D", "overstock", 41, 40), pos(2, "R", "order_due", 5, 40, order=35), pos(3, "X", "order_due", 5, 40, order=9, sku="B")]
    transfers, _ = match(items, min_units=2)
    assert transfers == []


def test_transfers_and_overview_endpoints(client):
    assert client.get("/api/v1/transfers").status_code == 404
    empty = client.get("/api/v1/overview").json()
    assert empty["forecast"] is None and empty["inventory"] is None and empty["watchlist"] == []

    seed(client)
    import_inventory(
        client,
        [
            {"store_code": "S1", "sku": "A1", "snapshot_date": END.isoformat(), "on_hand": 0, "on_order": 0},
            {"store_code": "S2", "sku": "A1", "snapshot_date": END.isoformat(), "on_hand": 5000, "on_order": 0},
            {"store_code": "S1", "sku": "B2", "snapshot_date": END.isoformat(), "on_hand": 40, "on_order": 0},
            {"store_code": "S2", "sku": "B2", "snapshot_date": END.isoformat(), "on_hand": 40, "on_order": 0},
        ],
    )
    forecast(client)
    plan = client.post("/api/v1/inventory/plans", json={}).json()
    items = items_by_key(client, plan["id"])

    t = client.get("/api/v1/transfers").json()
    assert t["plan_id"] == plan["id"] and t["data_source"] == "synthetic"
    moves = [m for m in t["transfers"] if m["sku"] == "A1"]
    need = items[("S1", "A1")]["recommended_order_qty"]
    assert moves == [m for m in moves if (m["from_store"], m["to_store"]) == ("S2", "S1")]
    assert sum(m["units"] for m in moves) == need and moves[0]["receiver_status"] == "stockout"
    assert moves[0]["receiver_remaining_order"] == 0 and moves[0]["value"] == need * 80
    s = t["summary"]
    assert s["stockouts_covered"] == 1 and s["urgent_resolved"] >= 1
    assert s["purchase_units_after"] == s["purchase_units_before"] - s["units"]
    assert t["by_route"][0]["from_store"] == "S2"
    assert client.get("/api/v1/transfers", params={"store": "S9"}).json()["summary"]["transfers"] == 0
    assert client.get("/api/v1/transfers", params={"plan_id": 999}).status_code == 404

    export = client.get("/api/v1/transfers/export.csv")
    assert export.status_code == 200 and export.headers["content-type"].startswith("text/csv")
    lines = export.content.decode("utf-8").lstrip("\ufeff").strip().splitlines()
    assert lines[0].startswith("sku,product,from_store") and len(lines) == 1 + len(t["transfers"])
    assert client.get("/api/v1/transfers/export.csv", params={"plan_id": 999}).status_code == 404

    o = client.get("/api/v1/overview").json()
    assert o["data"]["stores"] == 2 and o["forecast"]["series_count"] == 4
    assert o["inventory"]["id"] == plan["id"] and o["transfers"]["units"] == s["units"]
    assert o["watchlist"][0]["status"] == "stockout" and o["watchlist"][0]["sku"] == "A1"
