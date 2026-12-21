# ShelfMind AI — API Reference

Base URL (local): `http://localhost:8000` · Interactive docs: `/docs` (Swagger) and `/redoc`.

> **Security:** reads are public. With `AUTH_ENABLED=true` the three write endpoints (imports,
> forecast runs, inventory plans) need a bearer token for an **analyst** or **admin**; see
> [security.md](security.md). Responses carry `Cache-Control: no-store` and security headers.

## System

| Method | Path | Description |
|---|---|---|
| GET | `/health` | Liveness: `{"status":"ok","project":"ShelfMind AI"}` |
| GET | `/health/db` | Database check: `status` (`ok`/`unavailable`), `dialect`, `migration_revision` |

## Data ingestion — `/api/v1/imports`

### `GET /api/v1/imports/entities`
Lists the importable entities with their required and optional columns, natural key and accepted
header aliases.

### `POST /api/v1/imports/{entity}`
Upload one CSV (UTF-8; Windows-1252 accepted) or XLSX file (first sheet) as multipart field `file`.
`entity` is one of `stores`, `suppliers`, `products`, `sales`, `inventory`.

Query parameters:

| Name | Default | Meaning |
|---|---|---|
| `duplicate_policy` | `skip` | When a row's key already exists in the database: `skip` keeps the stored row; `update` overwrites it |
| `is_synthetic` | `false` | Marks the batch as generated sample data |
| `allow_duplicate_file` | `false` | Allow re-importing a byte-identical file |

Returns **201** with the batch (always recorded, even when the file is rejected). Check `status`:

- `completed` — every row accepted
- `completed_with_errors` — some rows accepted, some rejected (see `errors_preview` / errors endpoint)
- `failed` — nothing saved (unreadable file, missing columns, identical file, or every row invalid)

Other responses: **404** unknown entity, **413** file over the size limit (25 MB default),
**422** invalid query parameter.

Import order: `suppliers` → `products`; `stores` → `sales` and `inventory`.

#### Columns per entity

Headers are matched case-insensitively; spaces and dashes count as underscores.

| Entity | Required | Optional | Natural key |
|---|---|---|---|
| stores | store_code, store_name | city, region, is_active | store_code |
| suppliers | supplier_code, supplier_name | lead_time_days, lead_time_std_days | supplier_code |
| products | sku, product_name | category, supplier_code, unit_cost, unit_price, is_active | sku |
| sales | store_code, sku, sales_date, units_sold | revenue, on_promotion | store_code + sku + sales_date |
| inventory | store_code, sku, snapshot_date, on_hand | on_order | store_code + sku + snapshot_date |

Accepted aliases include `date` → `sales_date`/`snapshot_date`, `qty`/`quantity`/`units` → `units_sold`,
`promo` → `on_promotion`, `store_id` → `store_code`. Unrecognised columns are ignored and listed in
the batch `message`.

#### Validation and missing values

| Rule | Error code |
|---|---|
| Required column absent from header | `missing_column` (whole file fails) |
| Required cell blank | `value_error` ("required value is missing") |
| Date not `YYYY-MM-DD` (or `YYYY/MM/DD`; real dates in XLSX) | `value_error` |
| Date in the future | `value_error` |
| Whole number expected (units, stock) | `value_error` |
| Negative units, stock, prices or lead times | `greater_than_equal` |
| Booleans: `true/false`, `yes/no`, `y/n`, `1/0` | `value_error` otherwise |
| Unknown store code, SKU or supplier code | `unknown_reference` |
| Same natural key twice in one file (first kept) | `duplicate_in_file` |

Blank optional cells: `is_active` → `true`, `on_order` → `0`, `on_promotion` → `false`, others stay
empty. With `duplicate_policy=update`, a blank optional cell in a master-data file leaves the stored
value unchanged; for sales and inventory rows the uploaded row replaces the stored one.

Codes and SKUs are case-sensitive. Thousands separators (`1,234.50`) are accepted in numbers.

### `GET /api/v1/imports`
Import history, newest first. Query: `entity`, `status`, `limit` (1–200, default 50), `offset`.

### `GET /api/v1/imports/{batch_id}`
One batch with `error_count` and the first 50 errors.

### `GET /api/v1/imports/{batch_id}/errors`
All stored errors for a batch. Query: `limit` (1–1000, default 200), `offset`.

## Master data — `/api/v1`

| Method | Path | Query | Description |
|---|---|---|---|
| GET | `/stores` | `search`, `limit`, `offset` | Stores ordered by code |
| GET | `/suppliers` | `limit`, `offset` | Suppliers with lead-time statistics |
| GET | `/products` | `search` (SKU or name), `category`, `limit`, `offset` | Products with category name and supplier code |
| GET | `/categories` | — | All categories with their product count (plain list, not paged) |
| GET | `/data/summary` | — | Row counts, sales date range, and `contains_synthetic_data` / `contains_real_data` flags |

Paged responses have the shape `{"items": [...], "total": n, "limit": n, "offset": n}`.

## Sales analytics — `/api/v1/analytics/sales`

Methodology and formulas: [analytics-methodology.md](analytics-methodology.md).

Common query parameters (all optional):

| Name | Meaning |
|---|---|
| `start`, `end` | Inclusive dates (`YYYY-MM-DD`). Default: the 90 days ending on the latest day with data |
| `store` | Store code; repeat for several (`?store=S001&store=S002`) |
| `sku` | SKU; repeat for several |
| `category` | Category name, case-insensitive |

Unknown codes, `start > end`, or a period over 1,098 days return **422**.
Every response has a `scope` object: period, filters, `records`, `synthetic_records`, `real_records`,
`unknown_source_records`, `data_source` (`none` / `synthetic` / `real` / `mixed`).

| Method | Path | Extra query | Returns |
|---|---|---|---|
| GET | `/summary` | — | Units, revenue, active SKUs/stores, avg daily units, promo share; previous equal-length period and % change |
| GET | `/timeseries` | `granularity` = `day`/`week`/`month`, `ma_window` (2–90, default 7) | Buckets with units, revenue, promo units, days with data, `is_partial`; SMA and EMA at day level |
| GET | `/by-product` | `abc_metric` = `revenue`/`units`, `a_threshold` (0.80), `b_threshold` (0.95), `sort` = `rank`/`units`/`revenue`/`sku`/`trend`, `abc_class`, `velocity`, `limit`, `offset` | Per SKU: units, revenue, shares, velocity and class, ABC class, CV and XYZ class, trend; plus an ABC summary |
| GET | `/by-store` | — | Per store: units, revenue, shares, avg daily units, SKUs sold |
| GET | `/by-category` | — | Same, per category |
| GET | `/seasonality` | — | Weekday and month indices, month-coverage note, promotion comparison |

## Demand forecasting — `/api/v1/forecast`

Methodology, models and accuracy definitions: [forecasting-methodology.md](forecasting-methodology.md).

| Method | Path | Description |
|---|---|---|
| GET | `/models` | The seven available models with descriptions |
| POST | `/runs` | Train, backtest and forecast. **Synchronous** (≈ 9 s for 128 series). Returns **201** with the run detail |
| GET | `/runs` | Run history, newest first. Query: `status`, `limit` (≤ 200), `offset` |
| GET | `/runs/{id}` | Run detail: data provenance, model leaderboard, selected-model accuracy, interval coverage, notes |
| GET | `/runs/{id}/series` | Forecast per store × SKU. Query: `store`, `sku`, `category`, `model`, `search`, `sort` = `forecast`/`wape`/`sku`/`store`, `limit` (≤ 500), `offset` |
| GET | `/runs/{id}/series/{series_id}` | Recorded history (`history_days`, default 56; null = no record), daily forecast with 80 % interval, every model's backtest scores |
| GET | `/runs/{id}/totals` | Recorded and forecast units per day summed over the run's series (`history_days`, default 56) |
| GET | `/runs/{id}/forecast.csv` | Download: one row per store × SKU × day with `forecast_units`, `lower_80`, `upper_80` (empty when the model has no interval), `model` and `data_source` |

`POST /runs` body (all optional):

```json
{"horizon_days": 28, "backtest_folds": 3, "store_codes": [], "skus": [], "category": null,
 "models": ["naive", "seasonal_naive", "moving_average", "seasonal_moving_average",
            "holt_winters", "croston_sba", "gradient_boosting"]}
```

`horizon_days` 7–90; `backtest_folds` 1–6 (fewer are used if the history is too short, and `message`
says so). **422**: unknown store/SKU/category/model, no matching sales, fewer than 56 days of history,
or more than 5,000 series. Run endpoints return **404** for an unknown run and **409** when the run did
not complete. Every run records whether its training data was synthetic (`data_source`) and adds a note
when it was.

## Inventory optimisation — `/api/v1/inventory`

Formulas, statuses and flags: [inventory-methodology.md](inventory-methodology.md).

| Method | Path | Description |
|---|---|---|
| POST | `/plans` | Build a replenishment plan from a completed forecast run and the latest inventory snapshots (≈ 1 s for 128 items). Returns **201** with the plan detail |
| GET | `/plans` | Plan history, newest first. Query: `limit` (≤ 200), `offset` |
| GET | `/plans/{id}` | Plan detail: parameters, data provenance, status counts, totals, summaries `by_store` and `by_abc`, notes |
| GET | `/plans/{id}/items` | Recommendation per store × SKU. Query: `status` (repeatable), `store`, `abc` (`A`/`B`/`C`), `search` (SKU or name), `sort` = `urgency`/`order_value`/`excess_value`/`days_of_cover`/`sku`, `limit` (≤ 500), `offset` |
| GET | `/plans/{id}/items/{item_id}` | One item with every input (forecast, σ, lead time, snapshot, sales since snapshot) and result (safety stock, reorder point, order-up-to level, order quantity and value, days of cover, excess) |
| GET | `/plans/{id}/items/{item_id}/what-if` | The same item recalculated with other inputs; **nothing is saved**. Query (each optional, default the plan's value): `service_level` 0.5–0.999, `lead_time_days` 0–180, `lead_time_std_days` 0–60, `review_period_days` 1–28. Uses the plan's forecast, backtest error, stock and on-order quantity. Returns `plan` and `what_if` (safety stock, reorder point, order-up-to, order quantity and value, days of cover, status) and the what-if `flags`; with no overrides both match the stored item |
| GET | `/plans/{id}/orders.csv` | Download the order list: items with a recommended order, grouped by supplier, then store and SKU, with order quantity and value, stock, reorder point, order-up-to level, days of cover and `data_source` |

`POST /plans` body (all optional):

```json
{"forecast_run_id": null, "service_levels": {"A": 0.98, "B": 0.95, "C": 0.90},
 "review_period_days": 7, "excess_days": 30, "default_lead_time_days": 7, "abc_window_days": 90}
```

`forecast_run_id` defaults to the latest completed run. Service levels 0.5–0.999; `review_period_days`
1–28; `excess_days` 7–365; `default_lead_time_days` 0–180; `abc_window_days` 28–365.
**404** unknown forecast run or plan; **409** forecast run not completed; **422** no completed forecast
run exists, or invalid parameters. Item statuses: `stockout`, `below_reorder_point`, `order_due`,
`healthy`, `overstock`, `no_demand`, `no_snapshot`.

## Stock transfers — `/api/v1/transfers`

Rules: [transfer-methodology.md](transfer-methodology.md).

`GET /api/v1/transfers` — transfers computed from an inventory plan. Query: `plan_id` (default: the
latest plan; **404** when none exists), `min_units` (1–1000, default 2), `store` (only transfers from
or to this store code). Returns `plan_id`, `forecast_run_id`, `as_of`, `data_source`,
`inventory_data_source`, `summary` (`transfers`, `units`, `value`, `skus`, `receivers`,
`urgent_receivers`, `urgent_resolved`, `stockouts_covered`, `purchase_units_before`,
`purchase_units_after`, `same_region_share`), `by_route`, `transfers` (one row per SKU and store
pair with receiver status, days of cover before and after, remaining supplier order and the donor's
stock against its order-up-to level) and `notes`.

`GET /api/v1/transfers/export.csv` — the same transfers (same query parameters) as a CSV download.

**CSV downloads** are UTF-8 with a byte-order mark (so Excel shows non-English names correctly). A text
cell that starts with `=`, `+`, `-` or `@` gets a leading `'` so spreadsheet programs never run it as a
formula. Every file carries a `data_source` column.

## Overview — `/api/v1/overview`

`GET /api/v1/overview` — one call for the Overview tab: `data` (row counts, date range,
synthetic/real flags), `forecast` (latest completed run: horizon, series, forecast vs last-28-day
average, best model and its WAPE, selected-model WAPE, interval coverage), `inventory` (latest plan
summary), `transfers` (its transfer summary) and `watchlist` (up to 8 items out of stock or below
the reorder point, most urgent first). Sections are `null` when the data does not exist yet.

## Authentication — `/api/v1/auth`

| Method | Path | Description |
|---|---|---|
| GET | `/config` | `{"auth_enabled": bool, "write_role": "analyst"}` |
| POST | `/login` | Body `{"username", "password"}` → `{"access_token", "token_type": "bearer", "expires_in", "user": {"username", "role"}}`. **401** wrong credentials, **429** too many failures, **404** when sign-in is disabled |
| GET | `/me` | The signed-in user (needs `Authorization: Bearer <token>`) |

Write endpoints answer **401** (with `WWW-Authenticate: Bearer`) without a valid token and **403**
when the role is below analyst. **503** means the server's `SECRET_KEY` is missing or too short.

## Planned endpoints (not implemented)

`/api/v1/reports/*`, user management.
