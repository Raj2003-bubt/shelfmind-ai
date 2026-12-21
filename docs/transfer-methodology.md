# Stock transfer methodology (Phase 6)

Code: `backend/app/transfers/engine.py` (matching) and `service.py` (API shape).
Endpoint: `GET /api/v1/transfers` ([api-reference.md](api-reference.md)).

Transfers are **computed on request from a saved inventory plan**; nothing is stored, so they always
match the plan they come from. Every transfer is a recommendation; nothing is executed.

## Inputs (per store × SKU, from the plan)

| Field | Meaning |
|---|---|
| `status` | Plan status: `stockout`, `below_reorder_point`, `order_due`, `healthy`, `overstock`, `no_demand`, … |
| `on_hand`, `inventory_position` (IP) | Stock counted at the snapshot and IP = on hand + on order − sales since the snapshot |
| `order_up_to` (S) | The item's own order-up-to level from the (R, S) policy |
| `recommended_order_qty` | What the plan would buy from the supplier |
| `region` | Store region, used to prefer nearby donors |

## Rules

1. **Donor surplus** = ⌊min(on hand, IP) − S⌋, never negative. A donor never drops below its own
   order-up-to level, so a transfer cannot create a new shortage at the sender.
2. **Need** of a receiver = its `recommended_order_qty`.
3. **Receivers** are items with status `stockout`, `below_reorder_point` or `order_due`, sorted by
   urgency (stockout first), then fewest days of cover.
4. **Urgent receivers** (stockout, below reorder point) may take surplus from any donor.
   **Routine top-ups** (`order_due`) only take stock that is idle at the donor (`overstock` or
   `no_demand`), so the system does not shuffle stock between stores that are both fine.
5. **Donor order**: same region first, then the largest remaining surplus.
6. Moves smaller than `min_units` (default 2) are skipped.
7. After transfers, `remaining_order` = need − received still goes to the supplier.

## Summary figures

`transfers`, `units`, `value` (at unit cost), `urgent_receivers` (urgent items that received stock),
`urgent_resolved` (of those, back at or above the reorder point), `stockouts_covered`,
`purchase_units_before` / `after` (supplier units without and with transfers) and `same_region_share`.

## Limitations

- No transport cost, distance or lead time between stores; regions are the only proximity signal.
- One plan at a time; transfers are not tracked once made.
- An empty result is a valid outcome: it means no store has stock above its order-up-to level that a
  store in need could use. On the synthetic demo data this is common.
