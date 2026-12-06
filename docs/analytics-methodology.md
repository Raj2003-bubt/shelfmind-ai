# ShelfMind AI — Sales Analytics Methodology

This document explains how every figure returned by `/api/v1/analytics/*` is calculated.
Code: `backend/app/analytics/` (`stats.py` holds the formulas, `service.py` the queries).

## Data and scope

- Source table: `sales_records` — one row per store × SKU × day (units sold, revenue, promotion flag).
- Filters: period (`start`, `end`, inclusive), store codes, SKUs, category. Defaults: `end` = the
  latest day with data for the chosen filters; `start` = 89 days earlier (a 90-day period).
- Every response contains a `scope` block: the period, the filters, the number of records used, and
  how many of those records came from **synthetic** batches, **real** batches, or an unknown source
  (`data_source` = `synthetic`, `real`, `mixed` or `none`). The dashboard must show this so synthetic
  results are never presented as business results.

**Missing days.** A store × SKU × day with no row is treated as *no data*, not as zero sales. A row
with `units_sold = 0` is a recorded zero. Day-level charts therefore show gaps rather than invented
zeros.

## Summary

| Figure | Definition |
|---|---|
| units, revenue | Sums over records in scope |
| active_skus | SKUs with at least one unit sold |
| days_with_data | Calendar days with at least one record |
| avg_daily_units | units ÷ calendar days in the period |
| promo_unit_share | units sold on promotion ÷ units |
| previous period | The same number of days immediately before `start`, same filters |
| change % | (current − previous) ÷ previous × 100; empty when the previous period has no records |

## Time series

- **Day:** units per calendar day (empty when no records).
- **Week:** ISO weeks starting Monday. **Month:** calendar months.
- `is_partial = true` when the selected period cuts a bucket short (e.g. the current month). Compare
  partial buckets using `avg_daily_units`, not total units.
- **SMA (simple moving average), day granularity:** mean of the observed daily totals in the trailing
  window of `ma_window` days. Missing days are skipped; a value is shown only when at least half the
  window has data.
- **EMA (exponential moving average):** `EMA_t = α·y_t + (1−α)·EMA_{t−1}` with `α = 2 / (ma_window + 1)`,
  seeded with the first observed value; missing days carry the previous value forward.

## Product performance

Computed per SKU from its daily totals (summed across the selected stores).

| Figure | Definition |
|---|---|
| avg_daily_units (velocity) | units ÷ calendar days in the period |
| days_observed | days on which the SKU has at least one record |
| days_with_sales | days with units > 0 |
| ABC class | Pareto ranking by revenue (default) or units. Ranked descending; a SKU is **A** while the cumulative share *before* it is below 80 %, **B** while below 95 %, else **C**. SKUs with zero value are C. Thresholds are adjustable (`a_threshold`, `b_threshold`) |
| velocity class | **fast** / **steady** / **slow** by terciles of avg_daily_units among SKUs that sold anything; **no_sales** for zero; **unclassified** when fewer than 3 SKUs sold |
| CV | coefficient of variation of daily units on observed days = sample standard deviation ÷ mean |
| XYZ class | **X** CV < 0.5 (stable), **Y** 0.5–1.0 (variable), **Z** ≥ 1.0 (erratic / intermittent) |
| trend | ordinary least-squares slope of daily units against day number, on observed days, expressed as % of the mean per 30 days. **growing** > +5 %, **declining** < −5 %, else **stable**. Needs ≥ 28 observed days, otherwise **insufficient_data** |

The catalogue in scope is every active product plus any product that sold in the period, so slow
and dormant SKUs appear (with zero sales) instead of silently disappearing.

## Store and category performance

Units, revenue, shares of the filtered total, units per calendar day, and number of SKUs with sales.
Products without a category are grouped as "Uncategorised".

## Seasonality and promotions

- **Weekday index:** average daily units on each weekday ÷ average daily units over all days with data.
  An index of 1.20 means that weekday sells about 20 % above an average day.
- **Month index:** the same by calendar month. The response states how many months are covered;
  with under two years of history a month index mixes seasonality with trend, and the note says so.
- **Promotion comparison:** average units per store × SKU × day with the promotion flag versus without.
  This is **descriptive, not causal**: promoted items and periods may differ in other ways
  (seasonality, product mix, stock availability).

## Known limitations

- Sales capped by stockouts are recorded as sold units; true demand (including lost sales) is higher
  on stockout days. Forecasting (Phase 4) will need to account for this using inventory snapshots.
- Per-SKU statistics are computed in the API process from aggregated daily rows. This is fast for
  thousands of SKUs over a year (≈ 30 ms for the 32-SKU synthetic set) but will need pre-aggregation
  or materialised views for very large catalogues.
