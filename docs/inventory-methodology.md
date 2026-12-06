# ShelfMind AI — Inventory Optimisation Methodology

How `/api/v1/inventory/*` turns a forecast into replenishment recommendations.
Code: `backend/app/inventory/`: `policy.py` (formulas, no database) and `service.py` (inputs, plans, API).

## What a plan is

A plan takes one **completed forecast run** (default: the latest) and, for every store × SKU in it,
combines:

| Input | Source |
|---|---|
| Daily demand forecast | `forecast_points` of the run (first day = day after the last day of sales history) |
| Forecast error σ (units/day) | backtest **RMSE of the model selected for that series** (`forecast_model_scores`) |
| Lead time L and its standard deviation σ_L (days) | the product's supplier (`suppliers.lead_time_days`, `lead_time_std_days`) |
| Stock on hand and on order | latest `inventory_snapshots` row on or before the forecast's last history day |
| Unit cost | `products.unit_cost` |
| ABC class | product revenue over the last `abc_window_days` (default 90), all stores together, A = top 80 % of revenue, B = next 15 %, C = rest |

The plan stores its parameters, every input and every intermediate value per item
(`inventory_plans`, `inventory_plan_items`), so each recommendation can be explained and recomputed.

## Policy: periodic review, order up to S

Orders are reviewed every **R** days (`review_period_days`, default 7). At a review, an item is ordered
up to the level **S**; the **reorder point s** marks items that cannot wait for the next review.

With D(T) = forecast demand over the next T days and d = D(R + L) / (R + L), the average daily
forecast over the protection period:

```
safety stock over T days   SS(T) = z · √( T·σ²  +  d²·σ_L² )
reorder point              s     = D(L)     + SS(L)
order-up-to level          S     = D(R + L) + SS(R + L)
inventory position         IP    = on hand + on order
recommended order          Q     = ⌈S − IP⌉ if IP < S, else 0
```

- **z** is the standard normal quantile of the target **cycle service level** (probability of no
  stockout during one replenishment cycle). Defaults by ABC class: **A 98 %, B 95 %, C 90 %**
  (`service_levels`, each 50–99.9 %).
- The first term of SS covers forecast error over T days, the second covers late or early deliveries.
- Fractional lead times use a fraction of the next day's forecast. When L + R runs past the forecast
  horizon, the extra days use the mean of the last 7 forecast days and the item is flagged
  `beyond_forecast_horizon`.
- **Days of cover** = days until cumulative forecast demand exceeds stock on hand (none beyond 365).
- **Excess** = stock position above S (units and value at unit cost). All stock counts as excess for
  items with no expected demand.

Worked example (also a unit test): forecast 10 units/day, σ = 3, L = 5, σ_L = 1, R = 7, 95 % (z = 1.645):
s = 50 + 1.645·√(5·9 + 100·1) = 69.81; S = 120 + 1.645·√(12·9 + 100·1) = 143.72. With 40 on hand and 20
on order, IP = 60 < s, so the item is *below reorder point* and Q = ⌈143.72 − 60⌉ = 84.

## Status of an item (first match wins)

| Status | Rule | Meaning |
|---|---|---|
| `no_snapshot` | no inventory snapshot on or before the plan date | nothing can be recommended |
| `no_demand` | d < 0.01 units/day | not expected to sell; stock is idle |
| `stockout` | on hand ≤ 0 | out of stock now (even if stock is on order) |
| `below_reorder_point` | IP < s | order now, before the next review |
| `overstock` | excess > `excess_days` (default 30) × d | more than a month of stock above S |
| `order_due` | Q > 0 | top up at this review |
| `healthy` | otherwise | |

The API sorts by this urgency (then days of cover) by default.

## Data adjustments and flags

Each item carries `flags` that say which inputs were assumed:

| Flag | When | What is done |
|---|---|---|
| `on_hand_estimated` | the snapshot is older than the plan date | on hand = snapshot − recorded sales since; **deliveries since the snapshot are unknown**, so this can understate stock |
| `stale_snapshot` | snapshot more than 7 days old | as above; treat with care |
| `lead_time_assumed` | product has no supplier lead time | `default_lead_time_days` (7) |
| `lead_time_variability_unknown` | no lead-time standard deviation | σ_L = 0 (no delivery-variability buffer) |
| `error_std_assumed` | no backtest score for the selected model | σ = √d (Poisson assumption) |
| `forecast_not_backtested` | forecast came from the fallback for short histories | accuracy unknown |
| `intermittent_demand` | ≥ 30 % zero days in history | the normal approximation is rough for sparse sellers |
| `zero_forecast_replaced_by_recent_sales` | forecast ≈ 0 while the last 28 days had sales | demand = average units per recorded day over the last 28 days |
| `beyond_forecast_horizon` | L + R longer than the forecast | tail mean used |
| `unit_cost_missing` | no unit cost | no money values |

**Why the zero-forecast rule exists.** Forecast models are chosen per series by lowest backtest MAE. For
slow, sparse sellers, a forecast of zero can have the lowest MAE (most days sell nothing), so `naive`
sometimes forecasts zero for an item that still sells a few units a week. On the development data this
happened for 6 of 128 series, one of them out of stock. Planning stock from a zero forecast would hide
real demand, so the plan uses the recent sales rate instead and flags it. σ stays the selected model's
backtest RMSE, which for a zero forecast is at least the spread of daily sales (a cautious buffer).

## Assumptions and limitations

- **Synthetic data.** The development database contains only synthetic sales and inventory. Plans built
  on it show how the method works; they are not ordering advice. Plans record `data_source` (sales) and
  `inventory_data_source` (snapshots) and add a note when either is synthetic.
- **Daily forecast errors are treated as independent.** If errors persist over several days (a forecast
  that is too low stays too low), √T·σ understates the uncertainty and the buffer is too small.
- **Normal approximation** for demand over the lead time; rough for intermittent items.
- **Recorded sales are not true demand**: stockouts censor sales, so forecasts and buffers for items that
  often run out are too low. Stockout days cannot be identified from weekly snapshots.
- **Not included yet:** minimum order quantities, case packs, shelf capacity, shelf life, supplier
  order schedules, budget limits, holding and stockout costs (so no EOQ). Transfers between stores
  come in Phase 6.
- Lead time is per supplier, the same for every store.
- Plans compute in about a second for 128 items and are stored; they are not updated when new data is
  imported. Build a new plan after a new forecast run.
