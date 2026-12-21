"""
Stock transfer matching between stores (pure functions, no database).

For each SKU, stores whose stock is above their order-up-to level S can give
the surplus; stores that need an order (stockout, below reorder point, order
due) can receive. A donor never drops below its own S, on hand or on order, so
a transfer cannot create a new order or stockout at the donor:

    surplus = floor(min(on hand, inventory position) - S)
    need    = recommended order quantity (S - inventory position, rounded up)

Urgent receivers (stockout, below reorder point) may take any surplus; routine
top-ups (order due) only take stock that is otherwise idle (donor overstock or
no demand), since the supplier order would cover them in time. Receivers are
served most urgent first (stockout, below reorder point, order
due; then fewest days of cover). Each receiver takes from donors in the same
region first, then from the largest surplus. Moves below `min_units` are
skipped. Methodology: docs/transfer-methodology.md.
"""
from __future__ import annotations

import math
from collections import defaultdict
from dataclasses import dataclass, field

URGENCY = {"stockout": 0, "below_reorder_point": 1, "order_due": 2}
IDLE = ("overstock", "no_demand")


@dataclass
class Position:
    """One store x SKU from an inventory plan."""

    item_id: int
    store: str
    region: str | None
    sku: str
    status: str
    on_hand: float | None
    inventory_position: float | None
    order_up_to: float
    reorder_point: float
    recommended_order_qty: int
    avg_daily_forecast: float
    days_of_cover: float | None
    unit_cost: float | None


@dataclass
class Transfer:
    sku: str
    from_item: Position
    to_item: Position
    units: int
    same_region: bool


@dataclass
class Receipt:
    """What a receiver gets in total and how its position changes."""

    item: Position
    received: int = 0
    transfers: list[Transfer] = field(default_factory=list)

    @property
    def position_after(self) -> float:
        return (self.item.inventory_position or 0) + self.received

    @property
    def remaining_order(self) -> int:
        return max(0, self.item.recommended_order_qty - self.received)

    @property
    def resolves_urgency(self) -> bool:
        """An urgent item is back at or above its reorder point after the transfer."""
        return self.item.status in ("stockout", "below_reorder_point") and self.position_after >= self.item.reorder_point


def surplus(p: Position) -> int:
    if p.on_hand is None or p.inventory_position is None:
        return 0
    return max(0, math.floor(min(p.on_hand, p.inventory_position) - p.order_up_to + 1e-9))


def match(positions: list[Position], min_units: int = 2) -> tuple[list[Transfer], list[Receipt]]:
    by_sku: dict[str, list[Position]] = defaultdict(list)
    for p in positions:
        by_sku[p.sku].append(p)

    transfers: list[Transfer] = []
    receipts: list[Receipt] = []
    for sku in sorted(by_sku):
        items = by_sku[sku]
        available = {p.item_id: surplus(p) for p in items}
        receivers = sorted(
            (p for p in items if p.status in URGENCY and p.recommended_order_qty > 0 and p.on_hand is not None),
            key=lambda p: (URGENCY[p.status], p.days_of_cover if p.days_of_cover is not None else math.inf, p.store),
        )
        for r in receivers:
            receipt = Receipt(r)
            need = r.recommended_order_qty
            donors = sorted(
                (
                    d
                    for d in items
                    if d.item_id != r.item_id
                    and available[d.item_id] >= min_units
                    and (r.status != "order_due" or d.status in IDLE)
                ),
                key=lambda d: (d.region != r.region or d.region is None, -available[d.item_id], d.store),
            )
            for d in donors:
                if need < min_units:
                    break
                units = min(need, available[d.item_id])
                if units < min_units:
                    continue
                t = Transfer(sku, d, r, units, d.region is not None and d.region == r.region)
                transfers.append(t)
                receipt.transfers.append(t)
                receipt.received += units
                available[d.item_id] -= units
                need -= units
            if receipt.received:
                receipts.append(receipt)
    return transfers, receipts
