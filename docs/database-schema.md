# ShelfMind AI — Database Schema

> **Engine:** PostgreSQL 17 (development and production target). The same models also run on
> SQLite, which the test suite can use when no PostgreSQL test database is configured.
> **ORM / migrations:** SQLAlchemy 2.0 models in `backend/app/models/`, Alembic migrations in
> `backend/migrations/`. Current head: `b7b4640876dc` (initial schema).

## Entity overview

```
suppliers 1──* products *──1 categories
                 │
stores 1──*  sales_records        *──1 products
stores 1──*  inventory_snapshots  *──1 products

import_batches 1──* import_row_errors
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

`users`, `roles` (Phase 9), `purchase_orders`, `stock_movements`, `stock_transfers` (Phases 5–6),
`forecast_runs`, `forecast_results` (Phase 4), `audit_logs` (Phase 9).
