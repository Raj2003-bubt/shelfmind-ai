# ShelfMind AI — System Architecture

> **Stage:** v0.5.0 — Phase 5 (inventory optimisation API)  
> **Updated:** December 2026

---

## 1. High-Level Overview

ShelfMind AI is designed as a multi-tier SaaS platform that ingests retail sales data, applies machine-learning demand models, and surfaces actionable inventory decisions through a web dashboard.

```
┌─────────────────────────────────────────────────────────┐
│                    Browser / Client                      │
│         Next.js App Router SPA (port 3000)              │
└──────────────────────┬──────────────────────────────────┘
                       │  HTTPS / REST (JSON)
                       │  (requires NEXT_PUBLIC_API_URL in .env.local;
                       │   omit for demo/deploy-without-backend mode)
┌──────────────────────▼──────────────────────────────────┐
│               FastAPI Backend (port 8000)                │
│   ┌──────────┐  ┌────────────┐  ┌──────────────────┐   │
│   │ /health  │  │ /imports   │  │ /forecasts       │   │
│   │ (live)   │  │ (live)     │  │  (planned)       │   │
│   └──────────┘  └────────────┘  └──────────────────┘   │
└──────────────────────┬──────────────────────────────────┘
                       │
       ┌───────────────┼───────────────┐
       ▼               ▼               ▼
  PostgreSQL 17   ML Service      Redis Cache
  (live, local)   (planned)       (planned)
```

---

## 2. Current Implementation (v0.2.0)

### Frontend — `frontend/`

| Technology | Version | Purpose |
|------------|---------|---------|
| Next.js (App Router) | 16.4.x | File-based routing, React Server Components |
| TypeScript | 5.x | Type safety across all components |
| Tailwind CSS | 4.3.x | Utility-first styling, responsive design |
| ESLint | 9.x | Static analysis and code quality |

**Routing:**  
The dashboard is a **single-page application under `/`**. All five sections (Overview, Analytics, Forecasting, Inventory, Transfers) are rendered by tab-state in `app/page.tsx` — no separate URL route segments exist for each section.

**Current pages / routes:**
- `/` — Full dashboard SPA (tab-switched via `useState<TabKey>`)

**Key source files:**
| File | Purpose |
|------|---------|
| `app/page.tsx` | Root dashboard; holds `currentTab` and `isMobileOpen` state |
| `app/layout.tsx` | HTML shell and global metadata (no custom fonts loaded yet) |
| `components/Header.tsx` | Sticky header; environment-aware backend status (demo/checking/connected/offline) |
| `components/Sidebar.tsx` | Navigation rail; tab selection; mobile drawer |
| `components/SalesAnalyticsSection.tsx` | Chooses the live analytics view (API configured) or the static synthetic demo |
| `components/analytics/LiveSalesAnalytics.tsx` | Live analytics: filters, KPIs, ABC, product table, store/category shares, seasonality, promotion; data-source banner |
| `components/analytics/SalesTrendChart.tsx` | Dependency-free SVG chart; gaps for days without records, partial buckets drawn lighter |
| `lib/analytics.ts` | Typed client for `/api/v1/analytics/sales/*`, `/data/summary`, `/stores`, `/categories` |
| `lib/forecast.ts` | Typed client for `/api/v1/forecast/*` |
| `lib/http.ts` | Shared JSON GET/POST helper with API error messages |
| `components/forecast/LiveDemandForecasting.tsx` | Live forecasting: run picker, new run, KPIs, leaderboard, series table and detail |
| `components/forecast/ForecastChart.tsx` | SVG chart: recorded history, forecast, interval band |
| `components/analytics/ui.tsx` | Shared building blocks (data-source badge, notices, panels, KPI cards) |
| `components/DemandForecastingSection.tsx` | Chooses the live forecasting view (API configured) or the labelled static illustration |
| `components/InventoryHealthSection.tsx` | Inventory health metrics (synthetic) |
| `components/StockTransfersSection.tsx` | Lateral transfer queue (3 of 6 sample rows shown) |
| `lib/api.ts` | `getApiBaseUrl()` — reads `NEXT_PUBLIC_API_URL`; returns null in demo mode |
| `lib/syntheticData.ts` | Deterministic SVG chart data per time window (no Math.random) |

### Backend — `backend/`

| Technology | Version | Purpose |
|------------|---------|---------|
| Python | 3.12 | Runtime |
| FastAPI | 0.115.x | Async REST API framework |
| Uvicorn | latest | ASGI server with hot-reload |
| Pydantic / pydantic-settings | v2 | Validation and configuration |
| SQLAlchemy | 2.0 | ORM and database access |
| Alembic | 1.x | Schema migrations |
| PostgreSQL (psycopg 3) | 17 | Primary database |
| openpyxl | 3.1 | XLSX ingestion |
| NumPy | 2.5 | Statistical forecasting models |
| scikit-learn | 1.9 | Gradient-boosting forecaster (`HistGradientBoostingRegressor`) |
| Pytest | 8.x | Automated testing (PostgreSQL or SQLite) |

**Layers:** `routers/` (HTTP) → `ingestion/service.py` (business rules) → `models/` (ORM) → PostgreSQL.
Settings are read from `backend/.env` by `core/config.py`.

**Current endpoints:** see [api-reference.md](api-reference.md) — `/health`, `/health/db`,
`/api/v1/imports/*`, `/api/v1/stores`, `/api/v1/suppliers`, `/api/v1/products`, `/api/v1/data/summary`,
`/api/v1/analytics/sales/*` (methodology: [analytics-methodology.md](analytics-methodology.md)),
`/api/v1/forecast/*` (methodology: [forecasting-methodology.md](forecasting-methodology.md)).

**Schema:** see [database-schema.md](database-schema.md).

---

## 3. Demo Mode & Backend Connectivity

The frontend reads `process.env.NEXT_PUBLIC_API_URL` at build time:

```
NEXT_PUBLIC_API_URL set  → fetch ${API_URL}/health on mount; show live/offline status;
                            Sales Analytics fetches the analytics API from the browser
NEXT_PUBLIC_API_URL unset → "demo" state; no fetch attempted; shows "Demo mode" pill;
                            Sales Analytics shows a labelled static illustration
```

This prevents the deployed frontend from ever attempting to reach `localhost:8000` on a visitor's machine. Configure via `frontend/.env.local` (git-ignored) for local development.

---

## 4. Future Integration Points

### 4.1 Data Ingestion Layer (file upload implemented; connectors planned)

```
CSV/XLSX upload → validation → PostgreSQL (stores, products, sales_records, inventory_snapshots)
                       └──────→ import_batches + import_row_errors (history and error report)
```

- Implemented: synchronous CSV/XLSX upload with row validation, duplicate detection and import history
- Planned: POS/ERP connectors (Shopify, SAP), background processing for large files, transaction-level POS data

### 4.2 Demand Forecasting (Implemented — Phase 4)

```
sales_records → dense store×SKU×day matrix → rolling-origin backtests (all models)
             → per-series model choice → final forecast + empirical 80% interval
             → forecast_runs / forecast_series / forecast_model_scores / forecast_points
```

- Implemented: naive, seasonal naive, 28-day moving average, weekday moving average, damped
  Holt-Winters, Croston (SBA) and a global gradient-boosting model; MAE/RMSE/WAPE/bias/MASE; model
  leaderboard; out-of-fold interval coverage. Details: [forecasting-methodology.md](forecasting-methodology.md).
- Synchronous runs (≈ 9 s for 128 series); accuracy measured on synthetic data only.
- Planned: promotion/price/holiday inputs, stockout-corrected demand, background jobs, model monitoring.

### 4.3 Inventory Optimization (Implemented — Phase 5)

```
forecast run (points + selected-model RMSE) + supplier lead times + latest inventory snapshots
   + ABC class (90-day revenue) → periodic-review (R, S) policy per store × SKU
   → inventory_plans / inventory_plan_items
```

- Implemented: safety stock from forecast error and lead-time variability, reorder point, order-up-to
  level, recommended order quantity and value, days of cover, excess stock, status per item, service
  level per ABC class, flags for every assumed input. Details: [inventory-methodology.md](inventory-methodology.md).
- Planned: MOQ/case packs, holding and stockout costs (EOQ), stockout-corrected demand, transfer
  suggestions between stores (Phase 6).

### 4.4 Authentication & Multi-Tenancy (Planned)

- JWT-based auth (FastAPI + python-jose)
- Role-based access: `admin`, `store_manager`, `analyst`
- Tenant isolation at the database schema level

### 4.5 Infrastructure (Planned)

```
GitHub Actions CI → Docker images → Cloud Run / ECS
                               ↓
                       PostgreSQL (Cloud SQL / RDS)
                       Redis (Elasticache / Memorystore)
```

---

## 5. Data Flow Diagram (Planned)

```
Sales Data
    │
    ▼
[Ingestion API] ──► [Raw Storage (S3/GCS)]
    │
    ▼
[ETL / Feature Engineering]
    │
    ├──► [Training Pipeline] ──► [Model Registry]
    │                                    │
    └──► [Feature Store] ──────────────► [Inference Service]
                                               │
                                               ▼
                                      [FastAPI /forecasts]
                                               │
                                               ▼
                                      [Next.js Dashboard]
```

---

## 6. Non-Goals (Initial Phase)

- Real-time streaming (Kafka) — post-MVP
- Mobile native apps — web-responsive only
- Multi-cloud deployment — single-cloud first
- Self-serve onboarding — manual provisioning initially

---

## 7. ADRs (Architecture Decision Records)

| # | Decision | Rationale |
|---|----------|-----------|
| ADR-001 | Monorepo | Single repo simplifies cross-layer refactoring and CI |
| ADR-002 | FastAPI over Django | Async-first, Pydantic v2, better for ML service integration |
| ADR-003 | Next.js App Router | RSC reduce client bundle; layouts match SaaS shell pattern |
| ADR-004 | Tailwind CSS | No runtime CSS-in-JS overhead; consistent design tokens |
| ADR-005 | Pytest over unittest | Superior fixture system, async support, cleaner assertions |
| ADR-006 | Demo mode via env var | Prevents localhost fetch on deployed frontend; no hardcoded URLs |
| ADR-007 | Deterministic synthetic data | Honest demo controls; no Math.random(); stable SSR hydration |
| ADR-008 | Daily store × SKU sales grain | Matches the forecasting grain and common POS exports; transaction-level data can be aggregated on import later |
| ADR-009 | Every row carries `import_batch_id`; batches carry `is_synthetic` | Every figure is traceable to its source file; synthetic data can never be mixed up with real data |
| ADR-010 | Valid rows saved, invalid rows reported (not all-or-nothing per file) | Real exports usually contain a few bad rows; users get a precise error list instead of a blanket rejection. File-level problems still reject the whole file |
| ADR-011 | Tests run on PostgreSQL when configured, SQLite otherwise | Production-like checks locally, while the suite still runs anywhere |
| ADR-012 | Analytics computed on request: SQL aggregation + Python statistics | Always consistent with the latest import and fully traceable; fast enough at current scale. Revisit with materialised views for large catalogues |
| ADR-013 | Missing store-days are "no data", not zero | Avoids inventing zeros that would bias averages and forecasts |
| ADR-014 | Dashboard shows the API's `data_source` on every analytics view | Synthetic results can never be mistaken for business results; mixed sources get a separate warning |
| ADR-015 | Analytics fetched client-side, no chart or data library | The dashboard is already a client component; plain `fetch` + SVG keeps the bundle small and avoids new dependencies |
| ADR-016 | Forecast per store × SKU × day, every model backtested, best model chosen per series | Inventory and transfer decisions are per store; rolling-origin backtests give honest accuracy and make the choice of model evidence-based |
| ADR-017 | Statistical models in NumPy plus one global gradient-boosting model; no Prophet/statsmodels | Transparent, testable formulas and two well-known dependencies; the global model shares information across series and works for any catalogue size |
| ADR-018 | Empirical intervals from backtest residuals, with out-of-fold coverage reported | Distribution-free, and the stored coverage shows whether the intervals can be trusted |
| ADR-019 | Forecast runs persisted (runs, series, scores, points) | Inventory optimisation (Phase 5) and the dashboard read saved forecasts; every run keeps its data provenance |
| ADR-020 | Periodic-review order-up-to policy with a reorder point, not EOQ | Retail stores reorder on a schedule; the data has no holding or ordering costs, which EOQ needs |
| ADR-021 | Safety stock σ = backtest RMSE of the selected model | Uses measured forecast error for each series instead of the spread of sales, which would double-count predictable patterns |
| ADR-022 | Plans persisted with every input and intermediate value | Each recommendation can be explained and recomputed; the dashboard and Phase 6 transfers read saved plans |
| ADR-023 | Zero forecasts overridden by the recent sales rate for inventory | MAE-based model choice can forecast zero for sparse sellers; stocking to zero would hide real demand (flagged per item) |
| ADR-024 | Transfers computed on request from a saved plan; donors keep their own order-up-to level | No second source of truth to keep in sync; a transfer can never create a shortage at the sender |
| ADR-025 | Routine top-ups only take idle stock (overstock, no demand) | Avoids shuffling small quantities between stores that are both fine; urgent items may take any surplus |
| ADR-026 | Optional sign-in with standard-library scrypt and HS256 tokens; reads public, writes need analyst | No new dependencies; the dashboard stays viewable while data changes are protected on public deployments |
| ADR-027 | Hosted demo on SQLite seeded from a gzipped synthetic snapshot; scikit-learn optional | Serverless functions have no persistent disk and a size limit; the same code runs on PostgreSQL for real use |
| ADR-028 | Installable web app (PWA) instead of a native APK | The product is a live, networked dashboard; a manifest gives an installable, full-screen app on Android, iOS and desktop without a second codebase |
