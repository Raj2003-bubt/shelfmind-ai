"""
ShelfMind AI — FastAPI Application Entry Point
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import analytics, forecast, health, imports, inventory, master_data

settings = get_settings()

app = FastAPI(
    title="ShelfMind AI",
    description="AI-Powered Retail Demand Forecasting and Inventory Optimization Platform",
    version="0.5.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ---------------------------------------------------------------------------
# CORS — origins come from the CORS_ORIGINS setting (default: Next.js dev server)
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(health.router, tags=["System"])
app.include_router(imports.router)
app.include_router(master_data.router)
app.include_router(analytics.router)
app.include_router(forecast.router)
app.include_router(inventory.router)
