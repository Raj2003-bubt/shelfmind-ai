# ShelfMind AI

> **AI-Powered Retail Demand Forecasting and Inventory Optimization Platform**
>
> ⚠️ **Status: Initial foundation — no ML models or live data yet. Work in progress.**

ShelfMind AI is a professional portfolio project demonstrating a production-grade monorepo architecture for a retail intelligence platform. It pairs a Next.js dashboard with a Python/FastAPI backend, structured for future integration of time-series forecasting, inventory optimization, and multi-location stock management.

---

## Architecture Overview

```
shelfmind-ai/
├── frontend/          Next.js 15 · TypeScript · Tailwind CSS · App Router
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

### 2 — Start the Backend

```powershell
# From the monorepo root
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

### 3 — Start the Frontend

```powershell
# Open a second PowerShell window
cd C:\Users\hp\Projects\shelfmind-ai\frontend

npm.cmd install          # first time only
npm.cmd run dev
```

Dashboard is now available at **http://localhost:3000**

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

3 passed in 0.87s
```

### Frontend Lint

```powershell
cd C:\Users\hp\Projects\shelfmind-ai\frontend
npm.cmd run lint
```

---

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | Service liveness check |
| `GET` | `/docs` | Swagger UI |
| `GET` | `/redoc` | ReDoc documentation |

---

## Planned Features (Not Yet Implemented)

- 🤖 **Demand Forecasting** — Time-series models (Prophet / LSTM) per SKU
- 📦 **Inventory Optimization** — Reorder point & safety stock calculation
- 🔄 **Stock Transfers** — Multi-location redistribution recommendations
- 📊 **Sales Analytics** — Historical trend analysis and anomaly detection
- 🔐 **Authentication** — Role-based access (store manager, analyst, admin)
- 🗄️ **Database** — PostgreSQL with pgvector for embedding-based search

---

## License

MIT — portfolio project, not for production use.
