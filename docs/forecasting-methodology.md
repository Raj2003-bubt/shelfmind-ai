# ShelfMind AI — Demand Forecasting Methodology

How `/api/v1/forecast/*` produces forecasts and accuracy figures.
Code: `backend/app/forecasting/` — `models.py` (statistical models), `gbm.py` (gradient boosting),
`engine.py` (backtesting, selection, intervals), `service.py` (database and API).

## What is forecast

- **Unit:** units sold per **store × SKU × day**, for the next `horizon_days` (7–90, default 28) after
  the last day with data.
- **History:** every recorded day for the selected stores/SKUs/category, up to 730 days.
- **Missing days** (no record for a store × SKU × day) are treated as *unknown*, not zero (ADR-013).
  Models skip them; they are excluded from accuracy figures.
- **Recorded sales, not true demand.** When an item is out of stock, recorded sales understate demand.
  The inventory data has weekly snapshots only, so stockout days cannot be identified reliably yet;
  forecasts for items that often stock out will be low. Phase 5 inventory plans do not correct this either.
- **Promotions are not an input.** Future promotion plans are not in the data, and using actual promo
  flags in backtests would leak information the forecast would not have. Forecasts therefore assume a
  normal mix of promotion and non-promotion days.

## Models

| Key | Model | Forecast |
|---|---|---|
| `naive` | Naive | Last observed value |
| `seasonal_naive` | Seasonal naive | Value on the most recent observed day with the same weekday |
| `moving_average` | Moving average | Mean of observed days in the last 28 days |
| `seasonal_moving_average` | Weekday moving average | For each weekday, mean of that weekday over the last 8 weeks |
| `holt_winters` | Holt-Winters | Additive level + damped trend (φ = 0.9) + weekly seasonality. α ∈ {0.05, 0.1, 0.2, 0.4}, β ∈ {0, 0.02}, γ ∈ {0.05, 0.15}, chosen by in-sample one-step squared error. Needs 28 observed days, else uses the weekday moving average |
| `croston_sba` | Croston (SBA) | For intermittent demand: exponentially smoothed non-zero size *z* and interval *p* (α = 0.1); forecast (1 − α/2)·z/p |
| `gradient_boosting` | Gradient boosting (global) | One scikit-learn `HistGradientBoostingRegressor` (Poisson loss) across all series |

All forecasts are clipped at zero.

### Gradient boosting features

Direct multi-horizon model. Each training row is (series, origin day *o*, horizon *h*) → units on day
*o + h*, described only by information available at *o*:

`horizon`, `target_weekday`, mean of the last 7 / 28 / 56 days, standard deviation of the last 28 days,
share of zero days (28), share of observed days (56), same-weekday mean over the last 4 and 8 weeks,
ratio mean7 / mean28, and weekday factor (8-week weekday mean ÷ 56-day mean).

Training origins step back one week at a time from the cutoff (so they share the forecast origin's
weekday) and need 56 days of history. **Targets never pass the cutoff**, so backtests have no look-ahead
(covered by a test). Store and product IDs are not features, so the model works the same for any
catalogue size. Hyperparameters: learning rate 0.1, 100 iterations, 31 leaves, min 40 samples per leaf,
L2 = 1.0, fixed random state.

## Backtesting (rolling origin)

With horizon *H* and *K* folds, fold *k* trains on everything up to day *T − 1 − kH* and forecasts the
next *H* days (*T* = number of days). Folds that would leave fewer than 56 training days are dropped (the
run says so in `message`). A series is evaluated in a fold only if it has at least 28 observed days up to
that fold's origin. Every model is trained only on data up to the origin.

Per series and model, over all folds and observed days:

| Metric | Definition |
|---|---|
| MAE | mean \|forecast − actual\| |
| RMSE | √ mean (forecast − actual)² |
| WAPE | Σ\|forecast − actual\| ÷ Σ actual |
| Bias | (Σ forecast − Σ actual) ÷ Σ actual — negative means under-forecasting |
| MASE | MAE ÷ in-sample seasonal-naive MAE (mean \|y_t − y_{t−7}\| on the history before the latest fold) |

The **leaderboard** pools errors over series (WAPE, bias, MAE, RMSE), reports the median MASE, and the
**skill vs seasonal naive** = 1 − WAPE ÷ WAPE(seasonal naive).

## Model selection

Each series uses the model with the lowest backtest MAE (ties go to the simpler model). Series with too
little history to backtest use the weekday moving average (`selection_reason = insufficient_history`).

The "selected models" accuracy in a run is measured on the same folds used for selection, so it is
**optimistic**; use the leaderboard to compare methods.

## Prediction intervals

80 % intervals are **empirical**: the 10th and 90th percentiles of the selected model's backtest
residuals (actual − forecast) for that series are added to the forecast, clipped at zero. They need at
least 14 residuals; otherwise the series has no interval. The same width is used for every horizon day,
so the interval does not widen with the horizon.

**Calibration check:** `interval_coverage` is out-of-fold: each fold's actuals are checked against an
interval built from the *other* folds' residuals only. On the synthetic dev data, 80 % intervals contain
about 76 % (28-day horizon) to 78 % (90-day horizon) of actuals, i.e. slightly too narrow.

Intervals are per series. The run totals add up the point forecasts only: adding interval bounds would
overstate the uncertainty of the total.

## Results on the synthetic dev dataset (not business results)

The dev database holds a **generated** dataset (`scripts/generate_sample_data.py`): Poisson demand with
weekday, yearly and trend effects, promotions and stockouts. Accuracy on it says how the methods behave on
that generator, not how they will do on real sales. Run of 2026-12-06, 128 series, horizon 28, 3 folds:

| Model | WAPE | Bias | Median MASE | Skill vs seasonal naive | Series selected |
|---|---|---|---|---|---|
| Naive | 0.515 | +0.228 | 1.136 | −0.187 | 8 |
| Seasonal naive | 0.434 | −0.020 | 0.999 | 0 | 5 |
| Moving average (28 d) | 0.345 | −0.021 | 0.817 | 0.205 | 8 |
| Weekday moving average | 0.336 | −0.038 | 0.818 | 0.226 | 17 |
| Holt-Winters | 0.334 | −0.024 | 0.798 | 0.231 | 16 |
| Croston (SBA) | 0.346 | −0.053 | 0.818 | 0.202 | 19 |
| Gradient boosting | 0.324 | −0.036 | 0.805 | 0.254 | 55 |

Much of the remaining error is Poisson noise in daily units, which no model can predict. All models
under-forecast slightly, consistent with stockouts capping recorded sales and with promotions not
being an input.

## Performance

A run is computed synchronously in the API request: about 9 s for 128 series (28-day horizon, 3 folds)
and 12 s for a 90-day horizon on a laptop, mostly gradient-boosting training (once per fold plus once for
the final forecast) and Holt-Winters. Runs are limited to 5,000 series. Larger catalogues will need
background jobs (planned).

## Limitations and next steps

- Stockout-censored demand is not corrected (needs daily stock data).
- No promotion, price or holiday inputs; no yearly seasonality beyond what recent levels capture (one year
  of history is not enough to learn it reliably).
- Intervals do not widen with the horizon.
- Selecting by MAE can pick a zero forecast for sparse sellers (6 of 128 dev series chose a `naive`
  forecast of 0 while still selling a few units a week). Inventory plans replace such forecasts with the
  recent sales rate (flagged); the forecast itself is unchanged.
- Accuracy has only been measured on synthetic data. It must be re-measured on real sales before any
  forecast is used for ordering.
