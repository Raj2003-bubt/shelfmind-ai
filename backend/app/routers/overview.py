"""One call for the dashboard's Overview tab: loaded data, latest forecast, plan and transfers."""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.forecasting import service as forecast_service
from app.inventory import service as inventory_service
from app.inventory.schemas import InventoryPlanItemOut, InventoryPlanOut
from app.models import ForecastRun
from app.routers.master_data import data_summary
from app.schemas import DataSummary
from app.transfers.service import TransferSummary, latest_plan, transfer_plan

router = APIRouter(prefix="/api/v1", tags=["Overview"])


class ForecastOverview(BaseModel):
    run_id: int
    horizon_days: int
    forecast_start: str | None
    forecast_end: str | None
    series_count: int
    data_source: str
    forecast_avg_daily_units: float | None
    history_avg_daily_units_28: float | None
    best_model: str | None
    best_wape: float | None
    selected_wape: float | None
    interval_coverage: float | None


class Overview(BaseModel):
    data: DataSummary
    forecast: ForecastOverview | None
    inventory: InventoryPlanOut | None
    transfers: TransferSummary | None
    watchlist: list[InventoryPlanItemOut]


@router.get("/overview", response_model=Overview, summary="Dashboard overview: data, forecast, inventory, transfers")
def overview(db: Annotated[Session, Depends(get_db)]) -> Overview:
    forecast = None
    run = db.scalars(
        select(ForecastRun).where(ForecastRun.status == "completed").order_by(ForecastRun.id.desc()).limit(1)
    ).first()
    if run is not None:
        d = forecast_service.run_detail(db, run)
        ranked = sorted((r for r in d.leaderboard if r.wape is not None), key=lambda r: r.wape)
        forecast = ForecastOverview(
            run_id=d.id, horizon_days=d.horizon_days,
            forecast_start=d.forecast_start.isoformat() if d.forecast_start else None,
            forecast_end=d.forecast_end.isoformat() if d.forecast_end else None,
            series_count=d.series_count, data_source=d.data_source,
            forecast_avg_daily_units=d.forecast_avg_daily_units, history_avg_daily_units_28=d.history_avg_daily_units_28,
            best_model=ranked[0].name if ranked else None, best_wape=ranked[0].wape if ranked else None,
            selected_wape=d.selected_accuracy.wape if d.selected_accuracy else None,
            interval_coverage=d.interval_coverage,
        )

    inventory = transfers = None
    watchlist: list[InventoryPlanItemOut] = []
    plan = latest_plan(db)
    if plan is not None:
        inventory = InventoryPlanOut.model_validate(plan)
        transfers = transfer_plan(db, plan).summary
        watchlist, _ = inventory_service.list_items(
            db, plan, statuses=["stockout", "below_reorder_point"], store=None, abc_class=None, search=None,
            sort="urgency", limit=8, offset=0,
        )
    return Overview(data=data_summary(db), forecast=forecast, inventory=inventory, transfers=transfers, watchlist=watchlist)
