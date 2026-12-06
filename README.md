# ShelfMind AI

> **AI-Powered Retail Demand Forecasting and Inventory Optimization Platform**
>
> ⚠️ **Status: v0.5.0 — PostgreSQL database, data ingestion (Phase 2), sales analytics (Phase 3), demand forecasting with backtesting (Phase 4) and inventory optimisation API (Phase 5: safety stock, reorder points, order quantities) are working. The Sales Analytics, Demand Forecasting and Inventory Health tabs use the live API when a backend is configured. No authentication yet. Forecasts and inventory recommendations have only been produced from synthetic data.**

ShelfMind AI is a professional portfolio project demonstrating a production-grade monorepo architecture for a retail intelligence platform. It pairs a Next.js dashboard with a Python/FastAPI backend, structured for future integration of time-series forecasting, inventory optimization, and multi-location stock management.

---

## Architecture Overview

```
shelfmind-ai/
├── frontend/          Next.js 16 · TypeScript · Tailwind CSS v4 · App Router
│   ├── app/           App Router root (single-page dashboard at "/")
│   ├── components/    Dashboard sections and UI components
│   └── lib/           Utilities: api.ts, syntheticData.ts
├── backend/           Python 3.12 · FastAPI · SQLAlchemy 2 · Alembic · PostgreSQL 17
│   ├── app/
│   │   ├── main.py           Application entry point & middleware
│   │   ├── core/config.py    Settings (reads backend/.env)
│   │   ├── db/               Engine, sessions, declarative base
│   │   ├── models/           ORM models (master data, sales, inventory, imports)
│   │   ├── ingestion/        CSV/XLSX readers, row validation, import service
│   │   ├── analytics/        Sales analytics: filters, statistics, aggregation
│   │   ├── forecasting/      Forecast models, backtesting, model selection, intervals
│   │   ├── inventory/        Replenishment policy (safety stock, reorder point, order-up-to) and plans
│   │   └── routers/          /health, imports, master data, analytics, forecast, inventory
│   ├── migrations/           Alembic migrations
│   ├── scripts/              Synthetic dataset generator and loader
│   └── tests/                Pytest suite (PostgreSQL or SQLite)
├── docs/
│   ├── architecture.md       System design & ADRs
│   ├── database-schema.md    Tables, constraints, migrations
│   ├── api-reference.md      Endpoints, import columns, validation rules
│   ├── analytics-methodology.md  How every analytics figure is calculated
│   ├── forecasting-methodology.md  Models, backtesting, accuracy metrics
│   ├── inventory-methodology.md    Safety stock, reorder point, statuses, assumptions
│   └── development-log.md    Milestones and verification results
├── .gitignore
└── README.md
```

See [docs/architecture.md](docs/architecture.md) for the full system design.

---

## Prerequisites

| Tool | Version |
|------|---------|
| Node.js | v24.19.0 |
| npm | v11.17.0 |
| Python | 3.12.x |
| PostgreSQL | 17.x |
| Git | 2.52+ |

---

## Quick Start (Windows PowerShell)

> **Important:** Use `npm.cmd` and `npx.cmd` — PowerShell's execution policy blocks `.ps1` wrappers.

### 1 — Clone and enter the workspace

```powershell
cd C:\Users\hp\Projects\shelfmind-ai
```

### 2 — Start the Backend (optional for local dev)

```powershell
cd backend

# Create virtual environment (first time only)
python -m venv .venv

# Install dependencies (first time only)
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Configure the database (first time only): copy the template and fill in your
# local PostgreSQL credentials. backend/.env is git-ignored.
copy .env.example .env

# Create or upgrade the database schema
.\.venv\Scripts\python.exe -m alembic upgrade head

# Optional: generate and load the SYNTHETIC sample dataset (clearly flagged as synthetic)
.\.venv\Scripts\python.exe scripts\generate_sample_data.py
.\.venv\Scripts\python.exe scripts\load_sample_data.py

# Run the API server (hot-reload enabled)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

Without `backend/.env`, the API falls back to a local SQLite file (`backend/shelfmind-dev.db`).

API is now available at **http://localhost:8000**  
Interactive docs at **http://localhost:8000/docs**

### 3 — Configure the Frontend (local dev only)

Copy the example env file and enable the backend connection:

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\frontend
copy .env.local.example .env.local
```

> If you skip this step, the frontend runs in **demo mode** — backend status shows
> "Demo mode" and no health fetch is attempted. This is the correct behaviour when
> no backend is deployed (e.g., Vercel preview without a backend).

### 4 — Start the Frontend

```powershell
# Open a second PowerShell window
cd C:\Users\hp\Projects\shelfmind-ai\frontend

npm.cmd install          # first time only
npm.cmd run dev
```

Dashboard is now available at **http://localhost:3000**

---

## Dashboard Structure

The dashboard is a **single-page application (SPA) under `/`**. Navigation between sections is managed by tab-state in `app/page.tsx` — there are no separate URL routes for each section.

| Tab | Section | Status |
|-----|---------|--------|
| Overview | KPI cards, risk summary | Prototype |
| Sales Analytics | KPIs, units trend with moving average, ABC/velocity/XYZ/trend per SKU, store and category shares, weekday pattern, promotion comparison; period, granularity, store and category filters | **Live API** when `NEXT_PUBLIC_API_URL` is set (every view labelled with its data source); static synthetic illustration in demo mode |
| Demand Forecasting | Run forecasts (7–90 days), model leaderboard, totals chart, per store × SKU table, series detail with 80% interval and per-model backtest scores | **Live API** when `NEXT_PUBLIC_API_URL` is set (synthetic training data flagged); static illustration in demo mode |
| Inventory Health | Build replenishment plans from a forecast run (7- or 14-day review), stock-health composition, store and ABC summaries, recommendations per store × SKU with filters, and each item's calculation written out with its own numbers | **Live API** when `NEXT_PUBLIC_API_URL` is set (synthetic data flagged); static illustration in demo mode |
| Stock Transfers | Lateral rebalancing queue | Synthetic demo |

Overview and Stock Transfers display **static synthetic data** — not derived from real transactions or trained models. The dev database is loaded with a generated synthetic dataset, so the live Sales Analytics tab shows a prominent **SYNTHETIC DATA** banner until real sales are imported.

---

## Running Tests

### Backend Tests

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\backend
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

Tests use `TEST_DATABASE_URL` from `backend/.env` (a PostgreSQL database whose name contains
`test`; **every table there is dropped and recreated**). Without it they run on in-memory SQLite,
where the migration test is skipped.

### Frontend Lint

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\frontend
npm.cmd run lint
```

### Frontend Production Build

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\frontend
npm.cmd run build
```

---

## API Endpoints

| Method | Path | Description | Status |
|--------|------|-------------|--------|
| `GET` | `/health` | Service liveness check | ✅ Live |
| `GET` | `/health/db` | Database connectivity and migration revision | ✅ Live |
| `POST` | `/api/v1/imports/{entity}` | Upload CSV/XLSX: stores, suppliers, products, sales, inventory | ✅ Live |
| `GET` | `/api/v1/imports` | Import history (plus `/{id}` and `/{id}/errors`) | ✅ Live |
| `GET` | `/api/v1/stores`, `/suppliers`, `/products`, `/categories` | Master data with search and paging | ✅ Live |
| `GET` | `/api/v1/data/summary` | Loaded row counts; synthetic vs real data flags | ✅ Live |
| `GET` | `/docs` | Swagger UI | ✅ Live |
| `GET` | `/redoc` | ReDoc documentation | ✅ Live |
| `GET` | `/api/v1/analytics/sales/*` | Summary, time series, SKU (ABC/velocity/trend), store, category, seasonality | ✅ Live |
| `GET` | `/api/v1/forecast/models` | Available forecasting models | ✅ Live |
| `POST` | `/api/v1/forecast/runs` | Train, backtest and forecast (store × SKU × day) | ✅ Live |
| `GET` | `/api/v1/forecast/runs/*` | Run history, leaderboard, per-series forecasts with intervals, totals | ✅ Live |
| `POST` | `/api/v1/inventory/plans` | Replenishment plan from a forecast run and the latest inventory | ✅ Live |
| `GET` | `/api/v1/inventory/plans/*` | Plan history, summaries by store and ABC class, recommendation per store × SKU | ✅ Live |

Full details: [docs/api-reference.md](docs/api-reference.md). **There is no authentication yet** —
do not expose the backend publicly.

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_API_URL` | No | Frontend: backend base URL (e.g., `http://localhost:8000`). Omit to run in demo mode. |
| `DATABASE_URL` | Backend | SQLAlchemy URL, e.g. `postgresql+psycopg://shelfmind:…@localhost:5432/shelfmind` |
| `TEST_DATABASE_URL` | No | Test database (name must contain `test`) |
| `CORS_ORIGINS` | No | Comma-separated browser origins (default `http://localhost:3000`) |

Backend variables live in git-ignored `backend/.env`; see `backend/.env.example`.

> **Security:** `NEXT_PUBLIC_API_URL` is a URL only — never a secret. Never store tokens or passwords in `NEXT_PUBLIC_` variables (they are embedded in the client bundle).

---

## Deployment Notes

**No public backend is currently deployed.** The frontend can be deployed to Vercel as a static/SSR site. Without a deployed backend, it operates correctly in demo mode (no backend fetch attempts, accurate "Demo mode" status indicator).

---

## Planned Features (Not Yet Implemented)

- 🤖 **Forecasting extensions** — promotion/price/holiday inputs, stockout-corrected demand, background jobs
- 📦 **Inventory extensions** — minimum order quantities, case packs, holding/stockout costs, stockout-corrected demand
- 🔄 **Stock Transfers** — Multi-location redistribution recommendations
- 📊 **Sales anomaly detection** — flag unusual days and SKUs
- 🔐 **Authentication** — Role-based access (store manager, analyst, admin)
- 🏪 **Global store filtering** — the header dropdown is still a placeholder (Sales Analytics has its own working store filter)

---

## License

MIT — portfolio project, not for production use.
