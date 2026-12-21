"""ORM models. Importing this package registers every table on Base.metadata."""
from app.models.auth import User
from app.models.facts import InventorySnapshot, SalesRecord
from app.models.forecasting import ForecastModelScore, ForecastPoint, ForecastRun, ForecastSeries
from app.models.imports import ImportBatch, ImportRowError
from app.models.inventory import InventoryPlan, InventoryPlanItem
from app.models.master import Category, Product, Store, Supplier

__all__ = [
    "Category",
    "ForecastModelScore",
    "ForecastPoint",
    "ForecastRun",
    "ForecastSeries",
    "ImportBatch",
    "ImportRowError",
    "InventoryPlan",
    "InventoryPlanItem",
    "InventorySnapshot",
    "Product",
    "SalesRecord",
    "Store",
    "Supplier",
    "User",
]
