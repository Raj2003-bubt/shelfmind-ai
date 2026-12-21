# ShelfMind AI — Development Log

Newest entries first. Status words: **Verified** (tested and checked), **Completed**,
**In progress**, **Planned**, **Blocked**.

---

## 2026-12-21 — What-if, CSV downloads, alerts, search and a reorder calculator · Verified

**API.** `GET /inventory/plans/{id}/items/{item}/what-if` recalculates one recommendation with another
service level, lead time, lead-time spread or review period, from the plan's own forecast, backtest
error and stock; nothing is saved. With no overrides it reproduces the stored item exactly (tested on
every item). Three CSV downloads: the order list (`/inventory/plans/{id}/orders.csv`, grouped by
supplier), the transfers (`/transfers/export.csv`) and the daily forecast with its 80 % interval
(`/forecast/runs/{id}/forecast.csv`). Text cells that could run as spreadsheet formulas are escaped;
every file has a `data_source` column.

**Dashboard.** What-if sliders in each item's detail ("not saved", plan vs what-if vs change);
download buttons on the Forecasting, Inventory and Transfers tabs; a bell with the items out of stock
or below their reorder point, each opening its recommendation; Ctrl/Cmd + K search for products, tabs
and downloads; links that open one item (`#inventory?plan=3&item=264`); notifications after a
forecast run, plan or import; skeleton loading states, a short fade between tabs, a sticky sidebar on
desktop. **Home page.** "When should you reorder?": the dashboard's safety-stock and reorder-point
formula with example inputs and a live stock chart, labelled as example numbers.

**Checks.** Backend tests: PostgreSQL **144 passed**, SQLite **143 passed, 1 skipped** (5 new); `npm run lint` (no errors),
`tsc --noEmit` and `npm run build` pass. In the browser with the local API: deep link, sliders
(lead time 5 → 16 days moves the reorder point 50.3 → 120.1 for the example item), bell, search,
downloads (order list 118 rows = the plan's 118 items with an order), phone layout.

## 2026-12-21 — New look: scroll-story home page and restyled dashboard · Verified

**Work.** New visual identity ("a shop after closing time"): night green-black surfaces, shelf-lamp
amber, mint for forecasts, coral for stockouts; Archivo (wide) for headlines, IBM Plex Mono for
times and figures; new logo mark. A new home page at `/` tells one week in a shop over a three.js
aisle that the camera moves through as you scroll (stockout, forecast with its likely range,
reorder tags, transfers between branches). The dashboard moved to `/dashboard` and picks up the new
palette through the Tailwind theme; chart colours updated. The installed app (PWA) now opens
`/dashboard`. Example figures on the home page are marked as illustrations.

**Checks.** `npm run lint` (no errors), `tsc --noEmit`, `npm run build` all pass; every story stage,
the phone layout and the live dashboard tabs checked in the browser with the local API.

## 2026-12-21 — Permanent database on the live site (Neon PostgreSQL) · Verified

**Work.** Free Neon Postgres (`shelfmind-db`, region `iad1`) added from the Vercel Marketplace and
connected to `shelfmind-ai-api`; migrations to `6c362268a791`; the synthetic demo snapshot copied in
(15 tables, row counts identical, 135 s). Old SQLite setting kept as `SQLITE_DEMO_DATABASE_URL`.

**Fix (`fbc942a`).** Hosted `postgres://` URLs now use psycopg 3 (SQLAlchemy would pick psycopg2,
which is not installed), and prepared statements are off for the pooled endpoint.

**Tests.** SQLite **138 passed, 1 skipped**; PostgreSQL **139 passed** (5 new URL tests). Live:
`/health/db` reports PostgreSQL at head; overview unchanged (46,227 sales records); admin login 200;
plan #2 built in 0.5 s and still present after a fresh production deployment.

**Not run live:** a new forecast run, to keep the demo's forecast (made locally with gradient
boosting, which the hosted runtime omits) as the one shown.

---

## 2026-12-21 — Phases 6–12: transfers, overview, auth, QA, docs, production readiness · Verified

**Phase 6 — Stock transfers (Verified).** `app/transfers/engine.py` matches surplus (above each
donor's own order-up-to level) to stores in need; urgent items first, same region first, routine
top-ups only from idle stock. `GET /api/v1/transfers`. First version moved small amounts to stores
with 20+ days of cover; fixed by the idle-stock rule (dev plan #2: 10 transfers/115 units → 1
transfer/6 units covering a stockout).

**Phases 7–8 — API and frontend (Verified).** `GET /api/v1/overview`; live Overview, Stock Transfers
and Data Import tabs; tab links in the URL hash; sign-in control; honest demo labels everywhere.
Fix: the Data Import component sat in a folder matched by the `data/` ignore rule (commit `0223764`).

**Phase 9 — Security (Verified).** Optional sign-in (scrypt, HS256), roles, write endpoints need
analyst, login throttle, security headers, tightened CORS, `users` table (`6c362268a791`).

**Phases 10–12 — QA and production readiness.** Tests: PostgreSQL **134 passed**; SQLite **133
passed, 1 skipped** (migration test). Frontend lint, `tsc` and production build pass. Browser check
of every tab on the dev database: no console errors. Runtime requirements split from
scikit-learn/test tools; Vercel config; synthetic demo database (`scripts/build_demo_db.py`) checked
with the production settings: overview 0.07 s, writes 401 without a token, forecast without
scikit-learn 15.5 s. PWA manifest and icons. CI workflow written.

**Deployed (Verified):** dashboard https://shelfmind-ai-raj2003.vercel.app · API https://shelfmind-ai-api-raj2003.vercel.app (`/docs`). Two new projects in the
owner's own Vercel team; `shelfmindai2026` untouched. Fix found while deploying: a `pyproject.toml`
holding only pytest settings made Vercel install no dependencies, so the settings moved to
`pytest.ini`. Sign-in enabled (`SECRET_KEY`, admin account, `ENVIRONMENT=production`); live check:
admin login 200, plan built with the token in 0.8 s, 401 without a token or with a wrong password.

**CI (Verified):** pushed once the owner granted the `workflow` scope; first run green — backend
tests on SQLite and PostgreSQL 17, `alembic check`, frontend lint/types/build (about 1 min each).

**Limitations:** hosted demo data is synthetic and resets when the function restarts; transfers
ignore transport cost; tokens cannot be revoked individually.

---

## 2026-12-06 — Phase 5 (frontend): Live Inventory Health tab · Verified

**Work completed**
- `lib/inventory.ts` (typed client for `/api/v1/inventory`).
- Inventory Health tab with a backend configured: build a plan from a chosen forecast run with a 7- or
  14-day review period; switch between saved plans; KPIs (items needing action, recommended order units
  and value, stock value, stock above the order-up-to level); stock-health bar with every status; summaries
  by store and by ABC class (with service levels); recommendations table with "act now / order due /
  excess / all" filter, store filter, search, sorting and paging; item detail that writes out the safety
  stock, reorder point and order-up-to calculation with the item's own numbers and explains each flag.
- **BUILT FROM SYNTHETIC DATA** notice (or a mixed-data warning) from the plan's two data sources.
- Demo mode relabelled: "DEMO MODE · STATIC ILLUSTRATION · NOT FROM DATA" instead of "Optimization
  engine / algorithmic specification"; removed "Phase 3 will compute" and "1,420 active SKUs"; the formula
  shown matches the implemented one. Sidebar badge (Demo / Live API), sidebar note, header subtitle,
  footer and the Overview roadmap updated; the placeholder store selector is hidden on this tab.

**Checks:** `eslint` and `tsc --noEmit` clean; `next build` succeeds; the pre-rendered demo page has no
"Live API" text and no backend URL. In the browser against the dev database: plan #2 showed the same
figures as the API (16 items needing action, 2,682 units, stock value 689,283.00, statuses
4/12/72/39/1/0/0); S001/SKU-0008 detail showed s 50.3, S 95.0, order 38 units, 4,560.00, matching the
independent calculation; "Build new plan" with a 14-day review created plan #3 (8,152 units; same
4 stockouts and 12 below reorder point, as the reorder point does not depend on the review period); the
excess filter returned the single overstock item; no console errors. Figures are from synthetic data.

---

## 2026-12-06 — Phase 5 (backend): Inventory optimisation API · Verified

**Work completed**
- `app/inventory/policy.py`: periodic-review (R, S) policy with a reorder point. Safety stock
  z·√(T·σ² + d²·σ_L²) from the selected model's backtest RMSE and the supplier's lead-time variability;
  reorder point, order-up-to level, order quantity and value, days of cover, excess stock; item status
  (stockout, below reorder point, order due, healthy, overstock, no demand, no snapshot).
- `app/inventory/service.py` + `/api/v1/inventory` router: plans from a completed forecast run (default
  the latest), latest inventory snapshots (on hand estimated from sales since the snapshot), supplier lead
  times and unit costs; service level per ABC class (A 98 %, B 95 %, C 90 % by default); flags for every
  assumed input; summaries by store and ABC class; item list with filters, urgency sort and paging.
- Tables `inventory_plans`, `inventory_plan_items` (migration `dad821118125`, additive).
- API version 0.5.0. Docs: `docs/inventory-methodology.md`, API reference, schema, architecture
  (ADR-020 to ADR-023), README.

**Bug found while verifying and fixed:** 6 of 128 dev series had a `naive` forecast of 0 (lowest MAE for
sparse sellers) although they sold 5 to 21 units in the last 28 days, so the first plan labelled them
"no demand", including one that was out of stock. Plans now use the recent sales rate when the forecast is
about zero but recent sales exist (`zero_forecast_replaced_by_recent_sales`). Plan #1 in the dev database
was built before this fix; plan #2 is the corrected one. The forecast selection itself is unchanged and
the limitation is documented in the forecasting methodology.

**Checks:** 16 policy unit tests (hand-calculated example: s = 69.81, S = 143.72, order 84) and 7 API tests
(statuses, hand calculation of an item from the forecast API, on-hand estimate, service-level
monotonicity, filters, sorting, 404/409/422). Full suite: PostgreSQL 120 passed; SQLite 119 passed,
1 skipped. `alembic check` clean. On the dev database (synthetic data): plan from forecast run #3 built
in 0.7 s for 128 items; S001/SKU-0008 recomputed independently from raw table values (moving average,
RMSE 2.855, lead time 5 ± 1.5 days, 0 on hand, 57 on order, class A 98 %) gave s 50.26, S 94.95, order
38 units, 4,560.00, the same as the API. Plan #2: 4 stockouts (all four zero-stock items), 12 below
reorder point, 72 order due, 39 healthy, 1 overstock; 2,682 units recommended. These figures come from
synthetic data and are not business results.

**Limitations:** no MOQ, case packs, shelf capacity or costs (no EOQ); deliveries after a snapshot are
unknown; stockout-censored demand not corrected; daily forecast errors assumed independent.

---

## 2026-12-06 — Phase 4 (frontend): Live Demand Forecasting tab · Verified

**Work completed**
- `lib/forecast.ts` (typed client) and `lib/http.ts` (shared GET/POST helper; also used by the
  analytics client; shows FastAPI validation messages).
- Demand Forecasting tab with a backend configured: pick a recent run or start a new one (horizon
  14/28/56/90 days, 3 backtest windows) with a progress note; KPIs (forecast units/day vs last 28 days
  recorded, horizon total, lowest-WAPE model, out-of-fold interval coverage); recorded + forecast totals
  chart; model leaderboard (WAPE, bias, MASE, skill vs seasonal naive, series chosen); store × SKU table
  with store filter, search, sorting and paging; series detail with history, forecast, 80 % band and
  every model's backtest scores; the run's notes.
- **TRAINED ON SYNTHETIC DATA** notice (or a mixed-data warning) driven by the run's `data_source`.
- Demo mode relabelled: no more "Prophet / LightGBM / ensemble (planned)" or the non-existent
  `/forecast/predict` endpoint; the illustration names the implemented models and says it is static.
  Overview card and roadmap, header subtitle, sidebar badge/note and footer updated to match.
- Shared UI pieces moved to `components/analytics/ui.tsx`.

**Checks:** `eslint` clean; `tsc --noEmit` clean; `next build` succeeds (demo build: both live tabs show
"Demo", no "Live API" text, no Prophet claim). In the browser against the dev database: run #2 (90 days)
showed the same leaderboard as the API; series detail, paging and filters worked; "Run new forecast"
(28 days) created run #3 in about 10 s and switched to it. Run #3 reproduced run #1 exactly (22,043
forecast units, best WAPE 32.4 %, coverage 76 %). Sales Analytics still showed the verified totals after
the refactor.

**Known limitations:** a run blocks the request for 10–15 s (no background jobs yet); no way to delete
old runs from the UI; chart tooltips are native browser tooltips; the backend has no authentication, so
the "Run new forecast" button must only be exposed on a local or private deployment.

---

## 2026-12-06 — Phase 4 (backend): Demand forecasting API · Verified

**Work completed**
- `app/forecasting/`: six statistical models in NumPy (naive, seasonal naive, 28-day moving average,
  weekday moving average, damped Holt-Winters with weekly seasonality, Croston SBA) and a global
  gradient-boosting model (scikit-learn, Poisson loss, direct multi-horizon, origin-only features).
- Engine: rolling-origin backtests, MAE/RMSE/WAPE/bias/MASE per series and model, best model per
  series, 80 % empirical intervals from backtest residuals, out-of-fold interval coverage.
- Tables `forecast_runs`, `forecast_series`, `forecast_model_scores`, `forecast_points` (migration
  `59c837e21ed6`, additive, applied to the dev database; `alembic check` clean).
- API `/api/v1/forecast`: models, create run (synchronous), run history, run detail with leaderboard
  and notes, per-series list, series detail (history + forecast + scores), totals.
- Each run stores its data provenance and adds a note when trained on synthetic data.
- `docs/forecasting-methodology.md`. New dependencies: numpy 2.5.5, scikit-learn 1.9.1.

**Tests:** 97 passed on PostgreSQL; 96 passed + 1 skipped on SQLite. New: 17 model/engine unit
tests (hand-calculated Croston and backtest metrics, weekday alignment, a no-look-ahead test for the
gradient-boosting training set) and 12 API tests.

**Manual verification (dev database, synthetic data):** 28-day run over 128 series in 9.0 s; 90-day
run in 12.1 s. Leaderboard (28 days): gradient boosting WAPE 0.324, Holt-Winters 0.334, seasonal naive
0.434; 80 % intervals covered 76 % out of fold. The seasonal-naive backtest for S001 / SKU-0001
(82 points, MAE 8.5366, WAPE 0.2772, bias +0.0475) matched an independent computation from the raw CSV.

**Known limitations:** forecasts are of recorded sales (stockouts not corrected); no promotion or
holiday inputs; intervals do not widen with the horizon and were slightly narrow (76–78 % vs 80 %);
runs are synchronous; accuracy is measured on synthetic data only.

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
  *Resolved 2026-12-21:* it is the owner's own personal team (sole member, role Owner), now
  displayed as "Raj2003-bubt"; ShelfMind is deployed there with links free of the old slug.

## 2026-11-18 — Foundation stabilization sprint · Completed

See `docs/stabilization-report.md` (commit `707bc6c`).

## 2026-11-16 — Initial foundation · Completed

FastAPI `/health`, Next.js dashboard with synthetic demo data (commit `50ccb09`).
