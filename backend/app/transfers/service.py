"""Stock transfer recommendations computed from a saved inventory plan."""
from __future__ import annotations

from collections import defaultdict
from typing import Literal

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import InventoryPlan, InventoryPlanItem, Product, Store
from app.transfers.engine import Position, match

DataSource = Literal["none", "synthetic", "real", "mixed"]


class TransferOut(BaseModel):
    sku: str
    product_name: str
    from_store: str
    from_store_name: str
    to_store: str
    to_store_name: str
    units: int
    value: float | None
    same_region: bool
    receiver_status: str
    receiver_on_hand: float | None
    receiver_days_of_cover: float | None
    receiver_days_of_cover_after: float | None = Field(description="Approximate: stock after transfer / average daily forecast")
    receiver_remaining_order: int = Field(description="Units still to order from the supplier after all transfers")
    donor_on_hand: float | None
    donor_order_up_to: float
    donor_status: str


class RouteSummary(BaseModel):
    from_store: str
    to_store: str
    transfers: int
    units: int
    value: float | None


class TransferSummary(BaseModel):
    transfers: int
    units: int
    value: float | None
    skus: int
    receivers: int
    urgent_receivers: int = Field(description="Receivers that were out of stock or below their reorder point")
    urgent_resolved: int = Field(description="Of those, back at or above the reorder point after the transfers")
    stockouts_covered: int
    purchase_units_before: int
    purchase_units_after: int
    same_region_share: float | None


class TransferPlanOut(BaseModel):
    plan_id: int
    forecast_run_id: int
    as_of: str
    data_source: DataSource
    inventory_data_source: DataSource
    min_units: int
    summary: TransferSummary
    by_route: list[RouteSummary]
    transfers: list[TransferOut]
    notes: list[str]


def latest_plan(db: Session) -> InventoryPlan | None:
    return db.scalars(select(InventoryPlan).order_by(InventoryPlan.id.desc()).limit(1)).first()


def transfer_plan(db: Session, plan: InventoryPlan, min_units: int = 2, store: str | None = None) -> TransferPlanOut:
    rows = db.execute(
        select(InventoryPlanItem, Store.code, Store.name, Store.region, Product.sku, Product.name)
        .join(Store, Store.id == InventoryPlanItem.store_id)
        .join(Product, Product.id == InventoryPlanItem.product_id)
        .where(InventoryPlanItem.plan_id == plan.id)
    ).all()
    names: dict[int, tuple[str, str]] = {}
    positions = []
    for item, code, sname, region, sku, pname in rows:
        names[item.id] = (sname, pname)
        positions.append(
            Position(
                item_id=item.id, store=code, region=region, sku=sku, status=item.status, on_hand=item.on_hand,
                inventory_position=item.inventory_position, order_up_to=item.order_up_to,
                reorder_point=item.reorder_point, recommended_order_qty=item.recommended_order_qty,
                avg_daily_forecast=item.avg_daily_forecast, days_of_cover=item.days_of_cover, unit_cost=item.unit_cost,
            )
        )
    transfers, receipts = match(positions, min_units)
    remaining = {r.item.item_id: r.remaining_order for r in receipts}
    received = {r.item.item_id: r.received for r in receipts}

    def keep(t) -> bool:
        return store is None or store in (t.from_item.store, t.to_item.store)

    out: list[TransferOut] = []
    for t in transfers:
        if not keep(t):
            continue
        r, d = t.to_item, t.from_item
        after = None
        if r.avg_daily_forecast > 0 and r.on_hand is not None:
            after = round((r.on_hand + received[r.item_id]) / r.avg_daily_forecast, 1)
        out.append(
            TransferOut(
                sku=t.sku, product_name=names[r.item_id][1], from_store=d.store, from_store_name=names[d.item_id][0],
                to_store=r.store, to_store_name=names[r.item_id][0], units=t.units,
                value=round(t.units * r.unit_cost, 2) if r.unit_cost is not None else None,
                same_region=t.same_region, receiver_status=r.status, receiver_on_hand=r.on_hand,
                receiver_days_of_cover=r.days_of_cover, receiver_days_of_cover_after=after,
                receiver_remaining_order=remaining[r.item_id], donor_on_hand=d.on_hand,
                donor_order_up_to=round(d.order_up_to, 2), donor_status=d.status,
            )
        )

    routes: dict[tuple[str, str], list[TransferOut]] = defaultdict(list)
    for t in out:
        routes[(t.from_store, t.to_store)].append(t)

    def money(values) -> float | None:
        vals = [v for v in values if v is not None]
        return round(sum(vals), 2) if vals else None

    shown_receipts = [r for r in receipts if store is None or any(keep(t) for t in r.transfers)]
    urgent = [r for r in shown_receipts if r.item.status in ("stockout", "below_reorder_point")]
    before = sum(p.recommended_order_qty for p in positions if store is None or p.store == store)
    moved_in = sum(t.units for t in out if store is None or t.to_store == store)
    summary = TransferSummary(
        transfers=len(out),
        units=sum(t.units for t in out),
        value=money(t.value for t in out),
        skus=len({t.sku for t in out}),
        receivers=len(shown_receipts),
        urgent_receivers=len(urgent),
        urgent_resolved=sum(1 for r in urgent if r.resolves_urgency),
        stockouts_covered=sum(1 for r in urgent if r.item.status == "stockout"),
        purchase_units_before=before,
        purchase_units_after=before - moved_in,
        same_region_share=round(sum(t.units for t in out if t.same_region) / max(1, sum(t.units for t in out)), 3)
        if out
        else None,
    )
    notes = [
        "Donors keep at least their own order-up-to level (on hand and inventory position), so a transfer never "
        "triggers a new order or stockout at the sending store.",
        "Transfer costs, travel time between stores and handling capacity are not modelled; same-region donors are "
        "preferred as a proxy for distance.",
        f"Moves smaller than {min_units} units are skipped.",
    ]
    if "synthetic" in (plan.data_source, plan.inventory_data_source) or "mixed" in (
        plan.data_source, plan.inventory_data_source
    ):
        notes.insert(0, "Built from synthetic data: the transfers demonstrate the method, they are not real instructions.")
    return TransferPlanOut(
        plan_id=plan.id, forecast_run_id=plan.forecast_run_id, as_of=plan.as_of.isoformat(),
        data_source=plan.data_source, inventory_data_source=plan.inventory_data_source, min_units=min_units,
        summary=summary,
        by_route=sorted(
            (
                RouteSummary(from_store=a, to_store=b, transfers=len(v), units=sum(t.units for t in v), value=money(t.value for t in v))
                for (a, b), v in routes.items()
            ),
            key=lambda r: (-r.units, r.from_store, r.to_store),
        ),
        transfers=out,
        notes=notes,
    )
