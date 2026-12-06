# ShelfMind AI

> **AI-Powered Retail Demand Forecasting and Inventory Optimization Platform**
>
> ⚠️ **Status: Foundation Prototype v0.1.0 — no ML models, no live database, no authentication. Work in progress.**

ShelfMind AI is a professional portfolio project demonstrating a production-grade monorepo architecture for a retail intelligence platform. It pairs a Next.js dashboard with a Python/FastAPI backend, structured for future integration of time-series forecasting, inventory optimization, and multi-location stock management.

---

## Architecture Overview

```
shelfmind-ai/
├── frontend/          Next.js 16 · TypeScript · Tailwind CSS v4 · App Router
│   ├── app/           App Router root (single-page dashboard at "/")
│   ├── components/    Dashboard sections and UI components
│   └── lib/           Utilities: api.ts, syntheticData.ts
├── backend/           Python 3.12 · FastAPI · Uvicorn
│   ├── app/
│   │   ├── main.py           Application entry point & middleware
│   │   └── routers/
│   │       └── health.py     GET /health endpoint
│   └── tests/
│       └── test_health.py    Pytest test suite
├── docs/
│   └── architecture.md       System design & future integration points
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

# Run the API server (hot-reload enabled)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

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
| Sales Analytics | SKU velocity chart, ABC breakdown | Synthetic demo |
| Demand Forecasting | Probabilistic forecast envelope | Synthetic illustration |
| Inventory Health | Safety stock, DOI matrix | Synthetic demo |
| Stock Transfers | Lateral rebalancing queue | Synthetic demo |

All charts and tables display **static synthetic data** — not derived from real transactions or trained models.

---

## Running Tests

### Backend Tests

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\backend
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

Expected output:
```
tests/test_health.py::test_health_returns_200   PASSED
tests/test_health.py::test_health_response_body PASSED
tests/test_health.py::test_health_content_type  PASSED

3 passed in ~0.5s
```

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
| `GET` | `/docs` | Swagger UI | ✅ Live |
| `GET` | `/redoc` | ReDoc documentation | ✅ Live |
| `POST` | `/api/v1/forecast/predict` | SKU demand forecast | 🔲 Planned |
| `GET` | `/api/v1/inventory` | Inventory snapshots | 🔲 Planned |

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `NEXT_PUBLIC_API_URL` | No | Backend base URL (e.g., `http://localhost:8000`). Omit to run in demo mode. |

> **Security:** `NEXT_PUBLIC_API_URL` is a URL only — never a secret. Never store tokens or passwords in `NEXT_PUBLIC_` variables (they are embedded in the client bundle).

---

## Deployment Notes

**No public backend is currently deployed.** The frontend can be deployed to Vercel as a static/SSR site. Without a deployed backend, it operates correctly in demo mode (no backend fetch attempts, accurate "Demo mode" status indicator).

---

## Planned Features (Not Yet Implemented)

- 🤖 **Demand Forecasting** — Time-series models (Prophet / LightGBM / Ensemble) per SKU
- 📦 **Inventory Optimization** — Reorder point & safety stock calculation
- 🔄 **Stock Transfers** — Multi-location redistribution recommendations
- 📊 **Sales Analytics** — Real historical trend analysis and anomaly detection
- 🔐 **Authentication** — Role-based access (store manager, analyst, admin)
- 🗄️ **Database** — PostgreSQL with time-series schema
- 🏪 **Store Filtering** — Live per-store data filtering (dropdown currently disabled in prototype)

---

## License

MIT — portfolio project, not for production use.
