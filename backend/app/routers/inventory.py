"""
Inventory optimisation endpoints.

POST /plans turns a completed forecast run, the latest inventory snapshots and
supplier lead times into reorder points, order-up-to levels and recommended
order quantities per store x SKU. Methodology: docs/inventory-methodology.md.
"""
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.deps import require_role
from app.csv_export import csv_response
from app.db.session import get_db
from app.inventory import service
from app.inventory.schemas import (
    InventoryPlanDetail,
    InventoryPlanItemOut,
    InventoryPlanOut,
    InventoryPlanRequest,
    Status,
    WhatIfOut,
)
from app.models import ForecastRun, InventoryPlan
from app.schemas import Page

router = APIRouter(prefix="/api/v1/inventory", tags=["Inventory Optimisation"])

DB = Annotated[Session, Depends(get_db)]


def _get_plan(db: Session, plan_id: int) -> InventoryPlan:
    plan = db.get(InventoryPlan, plan_id)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Inventory plan {plan_id} not found")
    return plan


@router.post(
    "/plans",
    dependencies=[Depends(require_role("analyst"))],
    response_model=InventoryPlanDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Build a replenishment plan from a forecast run and the latest inventory",
)
def create_plan(req: InventoryPlanRequest, db: DB) -> InventoryPlanDetail:
    if req.forecast_run_id is not None:
        run = db.get(ForecastRun, req.forecast_run_id)
        if run is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Forecast run {req.forecast_run_id} not found")
        if run.status != "completed":
            raise HTTPException(status.HTTP_409_CONFLICT, f"Forecast run {run.id} is {run.status}")
    try:
        plan = service.build_plan(db, req)
    except service.PlanRequestError as exc:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, str(exc)) from exc
    return service.plan_detail(db, plan)


@router.get("/plans", response_model=Page[InventoryPlanOut], summary="Inventory plans, newest first")
def list_plans(
    db: DB,
    limit: Annotated[int, Query(ge=1, le=200)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[InventoryPlanOut]:
    total = db.scalar(select(func.count(InventoryPlan.id))) or 0
    plans = db.scalars(select(InventoryPlan).order_by(InventoryPlan.id.desc()).limit(limit).offset(offset)).all()
    return Page[InventoryPlanOut](
        items=[InventoryPlanOut.model_validate(p) for p in plans], total=total, limit=limit, offset=offset
    )


@router.get("/plans/{plan_id}", response_model=InventoryPlanDetail, summary="Plan summary by store and ABC class")
def get_plan(plan_id: int, db: DB) -> InventoryPlanDetail:
    return service.plan_detail(db, _get_plan(db, plan_id))


@router.get("/plans/{plan_id}/items", response_model=Page[InventoryPlanItemOut], summary="Recommendations per store x SKU")
def get_plan_items(
    plan_id: int,
    db: DB,
    item_status: Annotated[list[Status] | None, Query(alias="status")] = None,
    store: Annotated[str | None, Query(max_length=32)] = None,
    abc_class: Annotated[Literal["A", "B", "C"] | None, Query(alias="abc")] = None,
    search: Annotated[str | None, Query(max_length=100, description="Matches SKU or product name")] = None,
    sort: Literal["urgency", "order_value", "excess_value", "days_of_cover", "sku"] = "urgency",
    limit: Annotated[int, Query(ge=1, le=500)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[InventoryPlanItemOut]:
    plan = _get_plan(db, plan_id)
    items, total = service.list_items(
        db, plan, statuses=item_status, store=store, abc_class=abc_class, search=search,
        sort=sort, limit=limit, offset=offset,
    )
    return Page[InventoryPlanItemOut](items=items, total=total, limit=limit, offset=offset)


@router.get(
    "/plans/{plan_id}/items/{item_id}",
    response_model=InventoryPlanItemOut,
    summary="One recommendation with every input and intermediate value",
)
def get_plan_item(plan_id: int, item_id: int, db: DB) -> InventoryPlanItemOut:
    item = service.item_detail(db, _get_plan(db, plan_id), item_id)
    if item is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Item {item_id} is not part of plan {plan_id}")
    return item


@router.get(
    "/plans/{plan_id}/items/{item_id}/what-if",
    response_model=WhatIfOut,
    summary="Recalculate one recommendation with other service level, lead time or review period (not saved)",
)
def get_item_what_if(
    plan_id: int,
    item_id: int,
    db: DB,
    service_level: Annotated[float | None, Query(ge=0.5, le=0.999)] = None,
    lead_time_days: Annotated[float | None, Query(ge=0, le=180)] = None,
    lead_time_std_days: Annotated[float | None, Query(ge=0, le=60)] = None,
    review_period_days: Annotated[int | None, Query(ge=1, le=28)] = None,
) -> WhatIfOut:
    result = service.what_if(
        db,
        _get_plan(db, plan_id),
        item_id,
        service_level=service_level,
        lead_time_days=lead_time_days,
        lead_time_std_days=lead_time_std_days,
        review_period_days=review_period_days,
    )
    if result is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Item {item_id} is not part of plan {plan_id}")
    return result


ORDER_COLUMNS = [
    "supplier", "store_code", "store_name", "sku", "product", "category", "status", "order_qty", "unit_cost",
    "order_value", "on_hand", "on_order", "reorder_point", "order_up_to", "days_of_cover", "data_source",
]


@router.get(
    "/plans/{plan_id}/orders.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}, "description": "Order list as CSV"}},
    summary="Download the order list (items with a recommended order), grouped by supplier",
)
def download_orders(plan_id: int, db: DB) -> Response:
    plan = _get_plan(db, plan_id)
    rows = (
        [
            i.supplier_code, i.store_code, i.store_name, i.sku, i.product_name, i.category, i.status,
            i.recommended_order_qty, i.unit_cost, i.recommended_order_value, i.on_hand, i.on_order,
            round(i.reorder_point, 1), round(i.order_up_to, 1), i.days_of_cover, plan.data_source,
        ]
        for i in service.order_rows(db, plan)
    )
    return csv_response(f"shelfmind-orders-plan-{plan.id}-{plan.as_of.isoformat()}.csv", ORDER_COLUMNS, rows)
