# ShelfMind AI — System Architecture

> **Stage:** v0.3.0 — Phase 3 (sales analytics API)  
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
| `components/DemandForecastingSection.tsx` | Forecast envelope illustration; model candidates labelled as planned |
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
| Pytest | 8.x | Automated testing (PostgreSQL or SQLite) |

**Layers:** `routers/` (HTTP) → `ingestion/service.py` (business rules) → `models/` (ORM) → PostgreSQL.
Settings are read from `backend/.env` by `core/config.py`.

**Current endpoints:** see [api-reference.md](api-reference.md) — `/health`, `/health/db`,
`/api/v1/imports/*`, `/api/v1/stores`, `/api/v1/suppliers`, `/api/v1/products`, `/api/v1/data/summary`,
`/api/v1/analytics/sales/*` (methodology: [analytics-methodology.md](analytics-methodology.md)).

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

### 4.2 ML Forecasting Service (Planned)

```
Feature Store → Model Training → Model Registry → Inference API
```

**Candidate models (not trained or deployed):**
| Model | Use Case |
|-------|---------|
| Facebook Prophet | Seasonality-aware univariate forecasting |
| LightGBM | Multi-variate, store-SKU cross-features |
| LSTM (PyTorch) | Long-horizon sequence learning |
| Ensemble | Weighted blend based on SKU-level MAPE |

**Output (planned):** 7-day and 30-day demand forecasts per (store, SKU) pair with P10–P90 prediction intervals.

### 4.3 Inventory Optimization Engine (Planned)

Inputs: demand forecast + lead times + holding costs + stockout costs

Outputs:
- Reorder point (ROP) per SKU
- Economic Order Quantity (EOQ)
- Safety stock recommendation
- Transfer suggestions (overstock → understock stores)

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
