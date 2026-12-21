# ShelfMind AI — Database Schema

> **Engine:** PostgreSQL 17 (development and production target). The same models also run on
> SQLite, which the test suite can use when no PostgreSQL test database is configured.
> **ORM / migrations:** SQLAlchemy 2.0 models in `backend/app/models/`, Alembic migrations in
> `backend/migrations/`. Current head: `6c362268a791` (users), after `dad821118125` (inventory plans), `59c837e21ed6` (forecast tables) and
> `b7b4640876dc` (initial schema).

## Entity overview

```
suppliers 1──* products *──1 categories
                 │
stores 1──*  sales_records        *──1 products
stores 1──*  inventory_snapshots  *──1 products

import_batches 1──* import_row_errors

forecast_runs 1──* forecast_series 1──* forecast_points
                     forecast_series 1──* forecast_model_scores
                     forecast_series *──1 stores, products
import_batches 1──* (stores | suppliers | products | sales_records | inventory_snapshots).import_batch_id
```

Every data row records the `import_batch_id` that last wrote it, so any figure can be traced back
to the uploaded file it came from, and synthetic rows can be told apart from real ones.

## Tables

### `stores`
| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| code | varchar(32) | **unique**, natural key used in import files (`store_code`) |
| name | varchar(200) | required |
| city, region | varchar(120) | optional |
| is_active | boolean | default `true` |
| import_batch_id | FK → import_batches | `ON DELETE SET NULL` |
| created_at, updated_at | timestamptz | server defaults |

### `suppliers`
| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| code | varchar(32) | **unique** (`supplier_code`) |
| name | varchar(200) | required |
| lead_time_days | integer | mean supplier lead time; `>= 0` |
| lead_time_std_days | float | lead-time standard deviation; `>= 0` (used by safety-stock maths) |

### `categories`
| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| name | varchar(120) | **unique**. Created automatically by product imports; matched case-insensitively |

### `products`
| Column | Type | Notes |
|---|---|---|
| id | integer PK | |
| sku | varchar(64) | **unique**, case-sensitive |
| name | varchar(255) | required |
| category_id | FK → categories | optional, `SET NULL` |
| supplier_id | FK → suppliers | optional, `SET NULL` |
| unit_cost, unit_price | numeric(12,2) | optional, `>= 0` |
| is_active | boolean | default `true` |

### `sales_records`
Grain: **one row per store × product × calendar day** (see ADR-008).

| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| store_id | FK → stores | `RESTRICT` |
| product_id | FK → products | `RESTRICT` |
| sales_date | date | not in the future |
| units_sold | integer | `>= 0`. Returns are not supported yet |
| revenue | numeric(14,2) | optional, `>= 0` |
| on_promotion | boolean | default `false` |
| import_batch_id | FK → import_batches | |

Constraints and indexes: unique `(store_id, product_id, sales_date)`; index `(product_id, sales_date)`;
index `(sales_date)`.

### `inventory_snapshots`
Grain: **one row per store × product × snapshot date**.

| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| store_id, product_id | FK | `RESTRICT` |
| snapshot_date | date | not in the future |
| on_hand | integer | `>= 0` |
| on_order | integer | `>= 0`, default 0 |

Unique `(store_id, product_id, snapshot_date)`; index `(product_id, snapshot_date)`.

### `import_batches`
One row per upload attempt, including rejected files.

| Column | Notes |
|---|---|
| entity_type | `stores`, `suppliers`, `products`, `sales`, `inventory` |
| file_name, file_sha256, file_size_bytes | the SHA-256 blocks accidental re-imports of an identical file |
| status | `processing` → `completed` / `completed_with_errors` / `failed` |
| duplicate_policy | `skip` or `update` |
| is_synthetic | `true` for generated sample data |
| rows_total, rows_inserted, rows_updated, rows_skipped_existing, rows_duplicate_in_file, rows_rejected | outcome counts |
| message | human-readable notes (ignored columns, created categories, failure reason) |
| started_at, finished_at | timestamps |

### `import_row_errors`
Per-row problems for a batch (first 1,000 stored per batch): `row_number` (spreadsheet row, header = 1),
`column`, `error_code`, `message`, `raw_value` (truncated to 200 chars). Deleted with the batch (`CASCADE`).

### `forecast_runs`
One row per forecast request (`POST /api/v1/forecast/runs`), including failed runs.

| Column | Notes |
|---|---|
| status | `running` → `completed` / `failed` |
| horizon_days, backtest_folds_requested, backtest_folds | request and folds actually used |
| models, filters | JSON: models requested; store codes, SKUs, category |
| history_start, history_end, forecast_start, forecast_end | data used and days forecast |
| records, synthetic_records, real_records, unknown_source_records, data_source | provenance of the training data |
| series_count, interval_level, interval_coverage, gbm_trained | results |
| message, created_at, finished_at, duration_ms | |

### `forecast_series`
One row per store × SKU in a run: `selected_model`, `selection_reason` (`backtest` /
`insufficient_history` / `gbm_unavailable`), `observed_days`, `intermittent`, `history_mean_28`,
`forecast_total`, `has_interval`, and the selected model's backtest `mae`, `wape`, `bias`, `mase`.
Unique `(run_id, store_id, product_id)`; deleted with the run (`CASCADE`).

### `forecast_model_scores`
Backtest accuracy of every evaluated model for a series: `n_points`, error sums (`abs_error`,
`sq_error`, `error`, `actual`, so pooled metrics can be recomputed exactly) and `mae`, `rmse`, `wape`,
`bias`, `mase`. Unique `(series_id, model)`.

### `forecast_points`
`forecast_date`, `forecast` (expected units), `lower`, `upper` (80 % empirical interval; null when the
series had too few backtest residuals). Unique `(series_id, forecast_date)`.

### `inventory_plans`
One row per replenishment plan (`POST /api/v1/inventory/plans`). `forecast_run_id` (deleted with the
run, `CASCADE`), `params` (JSON: service levels, review period, excess days, default lead time, ABC
window), `as_of` (last day of sales history), `snapshot_date_min/max`, `data_source` (sales behind the
forecast), `inventory_data_source` (snapshots used), and results: `item_count`, `status_counts` (JSON),
`inventory_value`, `recommended_order_units`, `recommended_order_value`, `excess_value`, `message`.

### `inventory_plan_items`
One row per store × SKU in a plan (unique `(plan_id, store_id, product_id)`, deleted with the plan).
`forecast_series_id` (`SET NULL` if the series is deleted), `status` (indexed), `flags` (JSON),
`abc_class`, `service_level`, `z`; inputs `lead_time_days`, `lead_time_std_days`,
`review_period_days`, `avg_daily_forecast`, `error_std`, `snapshot_date`, `snapshot_on_hand`,
`sales_since_snapshot`, `on_hand` (estimated at the plan date), `on_order`, `unit_cost`; results
`demand_lead_time`, `demand_protection`, `safety_stock_lead_time`, `safety_stock`, `reorder_point`,
`order_up_to`, `inventory_position`, `days_of_cover`, `recommended_order_qty`,
`recommended_order_value`, `excess_units`, `excess_value`, `inventory_value`.

### `users`

Accounts for sign-in (Phase 9, migration `6c362268a791`): `id`, `username` (unique, up to 64 chars),
`password_hash` (scrypt, see [security.md](security.md)), `role` (`viewer`/`analyst`/`admin`,
default `viewer`), `is_active`, `created_at`, `last_login_at`. Passwords are never stored in plain
text. Transfers have no table: they are computed from `inventory_plan_items` on request.

## Migrations

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\backend
.\.venv\Scripts\python.exe -m alembic upgrade head      # apply
.\.venv\Scripts\python.exe -m alembic current           # show applied revision
.\.venv\Scripts\python.exe -m alembic check             # models vs migrations drift check
.\.venv\Scripts\python.exe -m alembic revision --autogenerate -m "describe change"
```

The URL comes from `DATABASE_URL` in `backend/.env`; `alembic.ini` holds no credentials.
`tests/test_migrations.py` upgrades a fresh test database, asserts there is no drift from the
models, and downgrades back to empty.

## Planned tables (not yet implemented)

`users`, `roles` (Phase 9), `purchase_orders`, `stock_movements`, `stock_transfers` (Phase 6 and later),
`audit_logs` (Phase 9).
