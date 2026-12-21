# ShelfMind AI

> **AI-Powered Retail Demand Forecasting and Inventory Optimization Platform**
>
> **Status: v1.0.0 — all twelve roadmap phases are built.** Data import, sales analytics, demand forecasting with backtesting, inventory optimisation, stock transfers, optional sign-in with roles, an installable web app (PWA) and a hosted-demo setup. Every result so far has been produced from **synthetic** data and is labelled as such.

ShelfMind AI helps multi-store retailers decide **what to order, how much, and where to move stock**. It forecasts demand per store × SKU × day, sets safety stock and reorder points from measured forecast error, recommends order quantities, and suggests transfers between stores before buying from suppliers. It pairs a Next.js dashboard with a Python/FastAPI backend.

Guides: [user guide](docs/user-guide.md) · [deployment](docs/deployment.md) · [security](docs/security.md) · [API](docs/api-reference.md) · methodology for [analytics](docs/analytics-methodology.md), [forecasting](docs/forecasting-methodology.md), [inventory](docs/inventory-methodology.md) and [transfers](docs/transfer-methodology.md).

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
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt   # runtime + scikit-learn + tests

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

A single page under `/dashboard`; the open tab is kept in the URL hash (`/dashboard#inventory`) so tabs can be
linked, and `#inventory?plan=3&item=264` opens one recommendation. The home page `/` tells one week in a shop
over a 3D aisle and has a reorder-point calculator that uses the dashboard's formula with example numbers.

| Tab | Section | With `NEXT_PUBLIC_API_URL` | Demo mode |
|-----|---------|------|------|
| Overview | Forecast, accuracy, items needing action, order value, stockout watchlist, five-step flow | **Live API** | Labelled illustration |
| Sales Analytics | Trends, ABC/velocity/XYZ/trend per SKU, store and category shares, seasonality, promotions | **Live API** | Labelled illustration |
| Demand Forecasting | Run forecasts, model leaderboard, totals, per-series forecasts with 80% intervals; forecast CSV download | **Live API** | Labelled illustration |
| Inventory Health | Build plans; safety stock, reorder point, order quantity and the full calculation per item; what-if sliders (service level, lead time, review period, not saved); order list CSV download | **Live API** | Labelled illustration |
| Stock Transfers | Surplus moved to stores out of stock or below reorder point, by route and item; CSV download | **Live API** | Labelled illustration |
| Data Import | Upload CSV/XLSX, see row-level errors and import history | **Live API** | Needs the API |

Every live view shows whether it was computed from synthetic, real or mixed data.

Across the dashboard: **Ctrl/Cmd + K** searches products in the latest plan and jumps to any tab or download;
the **bell** lists items out of stock or below their reorder point and opens each one; a notification confirms
a finished forecast run, plan or import.

---

## Running Tests

### Backend Tests

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\backend
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

Latest run (2026-12-21): PostgreSQL **144 passed**; SQLite **143 passed, 1 skipped**.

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
| `GET` | `/api/v1/forecast/runs/{id}/forecast.csv` | Daily forecast per store × SKU with the 80% interval, as CSV | ✅ Live |
| `POST` | `/api/v1/inventory/plans` | Replenishment plan from a forecast run and the latest inventory | ✅ Live |
| `GET` | `/api/v1/inventory/plans/*` | Plan history, summaries by store and ABC class, recommendation per store × SKU | ✅ Live |
| `GET` | `/api/v1/inventory/plans/{id}/items/{item}/what-if` | Same item recalculated with another service level, lead time or review period (not saved) | ✅ Live |
| `GET` | `/api/v1/inventory/plans/{id}/orders.csv` | Order list (items with an order), grouped by supplier, as CSV | ✅ Live |
| `GET` | `/api/v1/transfers` | Stock transfers computed from an inventory plan | ✅ Live |
| `GET` | `/api/v1/transfers/export.csv` | The same transfers as CSV | ✅ Live |
| `GET` | `/api/v1/overview` | Everything the Overview tab needs in one call | ✅ Live |
| `GET`/`POST` | `/api/v1/auth/config`, `/login`, `/me` | Sign-in and the current user | ✅ Live |

Full details: [docs/api-reference.md](docs/api-reference.md). With `AUTH_ENABLED=true` the `POST`
endpoints for imports, forecast runs and plans need an analyst or admin ([security](docs/security.md)).

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_API_URL` | No | Frontend: backend base URL (e.g., `http://localhost:8000`). Omit to run in demo mode. |
| `DATABASE_URL` | Backend | SQLAlchemy URL, e.g. `postgresql+psycopg://shelfmind:…@localhost:5432/shelfmind` (hosted `postgres://` URLs are accepted) |
| `TEST_DATABASE_URL` | No | Test database (name must contain `test`) |
| `CORS_ORIGINS` | No | Comma-separated browser origins (default `http://localhost:3000`) |
| `AUTH_ENABLED` | Public deployments | `true` protects imports, forecast runs and plans |
| `ENVIRONMENT` | No | `production` refuses to start with a weak `SECRET_KEY` |
| `SECRET_KEY` | With auth | ≥ 32 random characters, signs tokens (secret) |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | No | First administrator, created at startup (secret) |
| `DATABASE_SEED_FILE` | No | SQLite only: gzipped snapshot copied to `DATABASE_URL` at startup |

Backend variables live in git-ignored `backend/.env`; see `backend/.env.example`.

> **Security:** `NEXT_PUBLIC_API_URL` is a URL only — never a secret. Never store tokens or passwords in `NEXT_PUBLIC_` variables (they are embedded in the client bundle).

---

## Deployment

**Live demo (synthetic data):** home page https://shelfmind-ai-raj2003.vercel.app · dashboard https://shelfmind-ai-raj2003.vercel.app/dashboard · API docs https://shelfmind-ai-api-raj2003.vercel.app/docs

Two Vercel projects from this repository (API: root `backend`; dashboard: root `frontend`), with a
synthetic SQLite demo database for the hosted demo. Steps, variables and limits:
[docs/deployment.md](docs/deployment.md). The dashboard installs on phones and desktops as an app
(PWA): open it in Chrome or Safari and choose *Install app* / *Add to Home Screen*.

---

## Not yet implemented

- Forecast inputs for price, promotions and holidays; stockout-corrected demand; background jobs
- Minimum order quantities, case packs, holding and stockout costs; transport cost for transfers
- User management screens and password reset (users are created with `scripts/create_user.py`)
- Global store filter in the header

---

## License

MIT — portfolio project, not for production use.
