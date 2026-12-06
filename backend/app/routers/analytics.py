"""
Sales analytics endpoints. All figures are computed from sales_records at request
time; each response includes a `scope` block describing the data it used.
"""
from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.analytics import service
from app.analytics.filters import FilterError, SalesFilter, resolve_filter
from app.analytics.schemas import (
    GroupPerformanceReport,
    ProductPerformanceReport,
    SalesSummary,
    SalesTimeseries,
    SeasonalityReport,
)
from app.db.session import get_db

router = APIRouter(prefix="/api/v1/analytics", tags=["Sales Analytics"])


def sales_filter(
    db: Annotated[Session, Depends(get_db)],
    start: Annotated[date | None, Query(description="First day (default: 90 days before `end`)")] = None,
    end: Annotated[date | None, Query(description="Last day (default: latest day with data)")] = None,
    store: Annotated[list[str] | None, Query(description="Store code; repeat for several")] = None,
    sku: Annotated[list[str] | None, Query(description="SKU; repeat for several")] = None,
    category: Annotated[str | None, Query(max_length=120, description="Category name (case-insensitive)")] = None,
) -> SalesFilter:
    try:
        return resolve_filter(db, start=start, end=end, store_codes=store, skus=sku, category=category)
    except FilterError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc


Filter = Annotated[SalesFilter, Depends(sales_filter)]
DB = Annotated[Session, Depends(get_db)]


@router.get("/sales/summary", response_model=SalesSummary, summary="Sales KPIs vs the previous period")
def sales_summary(f: Filter, db: DB) -> SalesSummary:
    return service.sales_summary(db, f)


@router.get("/sales/timeseries", response_model=SalesTimeseries, summary="Sales over time")
def sales_timeseries(
    f: Filter,
    db: DB,
    granularity: Literal["day", "week", "month"] = "day",
    ma_window: Annotated[int, Query(ge=2, le=90, description="Moving-average window in days")] = 7,
) -> SalesTimeseries:
    return service.sales_timeseries(db, f, granularity, ma_window)


@router.get("/sales/by-product", response_model=ProductPerformanceReport, summary="SKU performance, ABC and velocity")
def sales_by_product(
    f: Filter,
    db: DB,
    abc_metric: Literal["revenue", "units"] = "revenue",
    a_threshold: Annotated[float, Query(gt=0, lt=1)] = 0.80,
    b_threshold: Annotated[float, Query(gt=0, le=1)] = 0.95,
    sort: Literal["rank", "units", "revenue", "sku", "trend"] = "rank",
    abc_class: Literal["A", "B", "C"] | None = None,
    velocity: Literal["fast", "steady", "slow", "no_sales", "unclassified"] | None = None,
    limit: Annotated[int, Query(ge=1, le=1000)] = 100,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ProductPerformanceReport:
    if a_threshold >= b_threshold:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "a_threshold must be below b_threshold")
    return service.product_performance(
        db, f, abc_metric=abc_metric, a_threshold=a_threshold, b_threshold=b_threshold,
        sort=sort, abc_class=abc_class, velocity=velocity, limit=limit, offset=offset,
    )


@router.get("/sales/by-store", response_model=GroupPerformanceReport, summary="Sales per store")
def sales_by_store(f: Filter, db: DB) -> GroupPerformanceReport:
    return service.group_performance(db, f, "store")


@router.get("/sales/by-category", response_model=GroupPerformanceReport, summary="Sales per category")
def sales_by_category(f: Filter, db: DB) -> GroupPerformanceReport:
    return service.group_performance(db, f, "category")


@router.get("/sales/seasonality", response_model=SeasonalityReport, summary="Weekday, month and promotion patterns")
def sales_seasonality(f: Filter, db: DB) -> SeasonalityReport:
    return service.seasonality(db, f)
