# ShelfMind AI — Development Log

Newest entries first. Status words: **Verified** (tested and checked), **Completed**,
**In progress**, **Planned**, **Blocked**.

---

## 2026-12-06 — Phase 3 (frontend): Live Sales Analytics tab · Verified

**Work completed**
- `frontend/lib/analytics.ts`: typed client for the analytics, data-summary, store and category
  endpoints (types mirror the backend schemas; API `detail` messages surface as errors).
- Sales Analytics tab, when `NEXT_PUBLIC_API_URL` is set: period (7D/30D/90D/1Y, ending on the
  latest day with data), granularity (day/week/month), store and category filters; KPI cards with
  previous-period change; units chart with 7-day SMA (gaps for days without records, partial
  weeks/months drawn lighter); ABC class summary; product table (ABC, velocity, XYZ, trend); store
  and category shares; weekday index; promotion comparison with the API's "not causal" note.
- Data source shown from the API's `scope.data_source` on every view: a **SYNTHETIC DATA** badge
  and banner, a separate warning for mixed real + synthetic data, "IMPORTED DATA" for real data.
- Loading, error (with retry) and empty-database states.
- Demo mode unchanged in behaviour (no backend → no fetch), but its labels now say it is a static
  illustration rather than "planned architecture". Sidebar badge, sidebar note and footer text
  depend on the mode, so the deployed demo never claims live data.
- Backend: `GET /api/v1/categories` for the category filter (test extended).

**Tests and checks:** backend 69 passed on PostgreSQL, 68 passed + 1 skipped on SQLite;
`eslint` clean; `tsc --noEmit` clean; `next build` succeeds (built without the API URL, the page
shows the "Demo" badge and no "Live API" text).

**Manual verification (browser, dev database with synthetic data):** default 90-day view showed
68,306 units, 8,303,168.75 revenue, 11,402 records (the totals verified against the CSV files in
the backend milestone). Store S003 + category Dairy showed 3,155 units, 380,929.75 revenue,
443 records, −7.9 % / −8.9 % vs the previous 90 days — identical to an independent computation from
the raw CSVs. Week and month views, the 1-year period, stopping the backend (error card) and
retrying after restart all behaved as expected.

**Known limitations:** the product table loads at most 200 SKUs per request (the total is shown);
revenue has no currency because the data carries none; chart tooltips are native browser tooltips;
the header's global store dropdown is still a placeholder (hidden on this tab).

---

## 2026-12-06 — Phase 3 (backend): Sales analytics API · Verified

**Work completed**
- `app/analytics/`: filter resolution with defaults and validation, data-provenance `scope` on every
  response, pure statistics module (SMA, EMA, ABC, velocity terciles, CV/XYZ, OLS trend).
- Endpoints under `/api/v1/analytics/sales/`: `summary` (with previous-period comparison),
  `timeseries` (day/week/month, partial-bucket flags, moving averages), `by-product` (ABC, velocity,
  variability, trend, sorting/filtering), `by-store`, `by-category`, `seasonality` (weekday and
  month indices, descriptive promotion comparison).
- `docs/analytics-methodology.md` documents every formula and assumption.

**Tests:** 69 passed on PostgreSQL; 68 passed + 1 skipped on SQLite. New: 14 unit tests for the
statistics and 15 API tests against a hand-calculated dataset.

**Manual verification:** with the API running on the synthetic dev data, units, revenue, record
count, promotion share, per-store, per-category, per-SKU (store-filtered) and weekly totals all
matched figures computed independently from the raw CSV files. Each endpoint answers in under 30 ms.

**Known limitations:** stockout days understate true demand; statistics are computed per request
(fine at current scale); the dashboard does not use these endpoints yet.

---

## 2026-12-06 — Phase 2: Database and data ingestion · Verified

**Work completed**
- Local PostgreSQL 17.12 installed (winget); role `shelfmind`, databases `shelfmind` (dev) and
  `shelfmind_test` (tests). Credentials are generated and live only in git-ignored `backend/.env`.
- Settings module (`pydantic-settings`), database engine/session management, `/health/db`.
- SQLAlchemy 2.0 models: stores, suppliers, categories, products, sales_records (daily grain),
  inventory_snapshots, import_batches, import_row_errors. Alembic initial migration `b7b4640876dc`.
- Ingestion pipeline for CSV/XLSX: header normalisation and aliases, row validation, missing-value
  rules, future-date checks, reference checks, in-file duplicate detection, identical-file detection,
  skip/update policy for existing rows, per-row error reporting, import history.
- API: `POST /api/v1/imports/{entity}`, import history/detail/errors, `/stores`, `/suppliers`,
  `/products`, `/data/summary`.
- Deterministic synthetic dataset generator (`scripts/generate_sample_data.py`) and loader
  (`scripts/load_sample_data.py`). All loaded batches are flagged `is_synthetic`.
- CORS origins now come from settings instead of being hardcoded.

**Tests:** 40 passed on PostgreSQL (`shelfmind_test`); 39 passed + 1 skipped (migration test) on
in-memory SQLite. Includes a migration drift test (models vs Alembic) and an end-to-end load of a
generated dataset.

**Manual verification:** synthetic dataset loaded into the dev database (4 stores, 4 suppliers,
32 products, 46,237 daily sales rows, 6,784 inventory snapshots, ~5 s). Running API checked over
HTTP: `/health/db`, `/api/v1/data/summary`, product search, and upload of a deliberately dirty file
(6 rows rejected with the expected error codes).

**Known limitations**
- No authentication: the backend must not be exposed publicly yet (Phase 9).
- Sales are daily store × SKU aggregates; transaction-level POS files and returns are not supported.
- Files are processed synchronously in memory (limits: 25 MB, 500,000 rows).
- Only ISO dates are accepted in CSV files, to avoid day/month ambiguity.
- The frontend does not use these endpoints yet (Phase 8).

**Next:** Phase 3 — sales analytics endpoints computed from `sales_records`.

---

## 2026-12-06 — Baseline and GitHub repository · Verified

- Baseline fixes committed (`75e07ce`): `.env.local.example` committed, documentation versions
  corrected, overclaiming Overview text removed, `docs/stabilization-report.md` added.
- Private repository created: `Raj2003-bubt/shelfmind-ai`; `master` pushed with full history.
- Vercel: account `raj2003-bubt` verified, but its default scope is
  `vercel-deployment-connected-prantom`. **Blocked** until the owner confirms which scope is personal.

## 2026-11-18 — Foundation stabilization sprint · Completed

See `docs/stabilization-report.md` (commit `707bc6c`).

## 2026-11-16 — Initial foundation · Completed

FastAPI `/health`, Next.js dashboard with synthetic demo data (commit `50ccb09`).
