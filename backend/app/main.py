"""
ShelfMind AI — FastAPI Application Entry Point
"""
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.auth.bootstrap import check_security, ensure_admin, seed_sqlite
from app.core.config import get_settings
from app.routers import (
    analytics,
    auth,
    forecast,
    health,
    imports,
    inventory,
    master_data,
    overview,
    transfers,
)

settings = get_settings()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    check_security(settings)
    seed_sqlite(settings)
    ensure_admin(settings)
    yield


app = FastAPI(
    title="ShelfMind AI",
    description="AI-Powered Retail Demand Forecasting and Inventory Optimization Platform",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS — origins come from the CORS_ORIGINS setting (default: Next.js dev server).
# Auth uses bearer tokens, not cookies, so credentials are not needed.
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
)

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for key, value in SECURITY_HEADERS.items():
        response.headers.setdefault(key, value)
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(health.router, tags=["System"])
app.include_router(auth.router)
app.include_router(imports.router)
app.include_router(master_data.router)
app.include_router(analytics.router)
app.include_router(forecast.router)
app.include_router(inventory.router)
app.include_router(transfers.router)
app.include_router(overview.router)
