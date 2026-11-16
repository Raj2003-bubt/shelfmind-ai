# ShelfMind AI — System Architecture

> **Stage:** Initial Foundation (v0.1.0)
> **Updated:** November 2026

---

## 1. High-Level Overview

ShelfMind AI is designed as a multi-tier SaaS platform that ingests retail sales data, applies machine-learning demand models, and surfaces actionable inventory decisions through a web dashboard.

```
┌─────────────────────────────────────────────────────────┐
│                    Browser / Client                      │
│            Next.js App Router (port 3000)               │
└──────────────────────┬──────────────────────────────────┘
                       │  HTTPS / REST (JSON)
┌──────────────────────▼──────────────────────────────────┐
│               FastAPI Backend (port 8000)                │
│   ┌──────────┐  ┌────────────┐  ┌──────────────────┐   │
│   │  /health │  │ /forecasts │  │  /inventory      │   │
│   │ (live)   │  │ (planned)  │  │  (planned)       │   │
│   └──────────┘  └────────────┘  └──────────────────┘   │
└──────────────────────┬──────────────────────────────────┘
                       │
       ┌───────────────┼───────────────┐
       ▼               ▼               ▼
  PostgreSQL      ML Service      Redis Cache
  (planned)       (planned)       (planned)
```

---

## 2. Current Implementation (v0.1.0)

### Frontend — `frontend/`

| Technology | Purpose |
|------------|---------|
| Next.js 15 (App Router) | File-based routing, React Server Components |
| TypeScript | Type safety across all components |
| Tailwind CSS | Utility-first styling, responsive design |
| ESLint | Static analysis and code quality |

**Current pages:**
- `/` — Dashboard overview with KPI placeholders
- `/analytics` — Sales analytics section (placeholder)
- `/forecasting` — Demand forecasting section (placeholder)
- `/inventory` — Inventory health section (placeholder)
- `/transfers` — Stock transfers section (placeholder)

### Backend — `backend/`

| Technology | Purpose |
|------------|---------|
| Python 3.12 | Runtime |
| FastAPI 0.115 | Async REST API framework |
| Uvicorn | ASGI server with hot-reload |
| Pydantic v2 | Request/response validation |
| Pytest 8 | Automated testing |

**Current endpoints:**
- `GET /health` → `{"status":"ok","project":"ShelfMind AI"}`

---

## 3. Future Integration Points

### 3.1 Data Ingestion Layer (Planned)

```
POS Systems → ETL Pipeline → PostgreSQL (normalized) → Feature Store
```

- Ingest from CSV export, Shopify API, or SAP connectors
- Scheduled via Celery + Redis or Apache Airflow
- Schema: `products`, `stores`, `sales_transactions`, `inventory_snapshots`

### 3.2 ML Forecasting Service (Planned)

```
Feature Store → Model Training → Model Registry → Inference API
```

**Candidate models:**
| Model | Use Case |
|-------|---------|
| Facebook Prophet | Seasonality-aware univariate forecasting |
| LightGBM | Multi-variate, store-SKU cross-features |
| LSTM (PyTorch) | Long-horizon sequence learning |
| Ensemble | Weighted blend based on SKU-level MAPE |

**Output:** 7-day and 30-day demand forecasts per (store, SKU) pair with confidence intervals.

### 3.3 Inventory Optimization Engine (Planned)

Inputs: demand forecast + lead times + holding costs + stockout costs

Outputs:
- Reorder point (ROP) per SKU
- Economic Order Quantity (EOQ)
- Safety stock recommendation
- Transfer suggestions (overstock → understock stores)

### 3.4 Authentication & Multi-Tenancy (Planned)

- JWT-based auth (FastAPI + python-jose)
- Role-based access: `admin`, `store_manager`, `analyst`
- Tenant isolation at the database schema level

### 3.5 Infrastructure (Planned)

```
GitHub Actions CI → Docker images → Cloud Run / ECS
                               ↓
                       PostgreSQL (Cloud SQL / RDS)
                       Redis (Elasticache / Memorystore)
```

---

## 4. Data Flow Diagram (Planned)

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

## 5. Non-Goals (Initial Phase)

- Real-time streaming (Kafka) — post-MVP
- Mobile native apps — web-responsive only
- Multi-cloud deployment — single-cloud first
- Self-serve onboarding — manual provisioning initially

---

## 6. ADRs (Architecture Decision Records)

| # | Decision | Rationale |
|---|----------|-----------|
| ADR-001 | Monorepo | Single repo simplifies cross-layer refactoring and CI |
| ADR-002 | FastAPI over Django | Async-first, Pydantic v2, better for ML service integration |
| ADR-003 | Next.js App Router | RSC reduce client bundle; layouts match SaaS shell pattern |
| ADR-004 | Tailwind CSS | No runtime CSS-in-JS overhead; consistent design tokens |
| ADR-005 | Pytest over unittest | Superior fixture system, async support, cleaner assertions |
