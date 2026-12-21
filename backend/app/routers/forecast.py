"""
Demand forecasting endpoints.

POST /runs trains and backtests every requested model on the stored sales
history, picks a model per store x SKU, and saves the forecasts. The GET
endpoints read saved runs. Methodology: docs/forecasting-methodology.md.
"""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.deps import require_role
from app.db.session import get_db
from app.forecasting import service
from app.forecasting.models import ALL_MODELS
from app.forecasting.schemas import (
    ForecastRunDetail,
    ForecastRunOut,
    ForecastRunRequest,
    ForecastSeriesDetail,
    ForecastSeriesOut,
    ForecastTotals,
    ModelInfo,
)
from app.models import ForecastRun
from app.schemas import Page

router = APIRouter(prefix="/api/v1/forecast", tags=["Demand Forecasting"])

DB = Annotated[Session, Depends(get_db)]


def _get_run(db: Session, run_id: int) -> ForecastRun:
    run = db.get(ForecastRun, run_id)
    if run is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Forecast run {run_id} not found")
    return run


def _completed(db: Session, run_id: int) -> ForecastRun:
    run = _get_run(db, run_id)
    if run.status != "completed":
        raise HTTPException(status.HTTP_409_CONFLICT, f"Forecast run {run_id} is {run.status}")
    return run


@router.get("/models", response_model=list[ModelInfo], summary="Available forecasting models")
def list_models() -> list[ModelInfo]:
    return [ModelInfo(key=m.key, name=m.name, description=m.description) for m in ALL_MODELS.values()]


@router.post(
    "/runs",
    dependencies=[Depends(require_role("analyst"))],
    response_model=ForecastRunDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Train, backtest and forecast (synchronous)",
)
def create_run(req: ForecastRunRequest, db: DB) -> ForecastRunDetail:
    try:
        run = service.run_forecast(db, req)
    except service.ForecastRequestError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    return service.run_detail(db, run)


@router.get("/runs", response_model=Page[ForecastRunOut], summary="Forecast run history, newest first")
def list_runs(
    db: DB,
    run_status: Annotated[Literal["running", "completed", "failed"] | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[ForecastRunOut]:
    stmt = select(ForecastRun)
    if run_status:
        stmt = stmt.where(ForecastRun.status == run_status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    runs = db.scalars(stmt.order_by(ForecastRun.id.desc()).limit(limit).offset(offset)).all()
    return Page[ForecastRunOut](
        items=[ForecastRunOut.model_validate(r) for r in runs], total=total, limit=limit, offset=offset
    )


@router.get("/runs/{run_id}", response_model=ForecastRunDetail, summary="Run detail with model leaderboard")
def get_run(run_id: int, db: DB) -> ForecastRunDetail:
    return service.run_detail(db, _get_run(db, run_id))


@router.get("/runs/{run_id}/series", response_model=Page[ForecastSeriesOut], summary="Forecast per store x SKU")
def get_run_series(
    run_id: int,
    db: DB,
    store: Annotated[str | None, Query(max_length=32)] = None,
    sku: Annotated[str | None, Query(max_length=64)] = None,
    category: Annotated[str | None, Query(max_length=120)] = None,
    model: Annotated[str | None, Query(max_length=32, description="Selected model")] = None,
    search: Annotated[str | None, Query(max_length=100, description="Matches SKU or product name")] = None,
    sort: Literal["forecast", "wape", "sku", "store"] = "forecast",
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[ForecastSeriesOut]:
    run = _completed(db, run_id)
    items, total = service.list_series(
        db, run, store=store, sku=sku, category=category, model=model, search=search,
        sort=sort, limit=limit, offset=offset,
    )
    return Page[ForecastSeriesOut](items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/runs/{run_id}/series/{series_id}",
    response_model=ForecastSeriesDetail,
    summary="One series: recorded history, forecast with interval, and every model's backtest scores",
)
def get_series_detail(
    run_id: int,
    series_id: int,
    db: DB,
    history_days: Annotated[int, Query(ge=7, le=365)] = 56,
) -> ForecastSeriesDetail:
    run = _completed(db, run_id)
    detail = service.series_detail(db, run, series_id, history_days)
    if detail is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Series {series_id} is not part of run {run_id}")
    return detail


@router.get("/runs/{run_id}/totals", response_model=ForecastTotals, summary="Recorded and forecast units per day, summed")
def get_run_totals(
    run_id: int,
    db: DB,
    history_days: Annotated[int, Query(ge=7, le=365)] = 56,
) -> ForecastTotals:
    return service.run_totals(db, _completed(db, run_id), history_days)
