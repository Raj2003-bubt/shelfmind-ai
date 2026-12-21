"""
Stock transfer recommendations between stores, computed from an inventory plan.
Methodology: docs/transfer-methodology.md.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.csv_export import csv_response
from app.db.session import get_db
from app.models import InventoryPlan
from app.transfers.service import TransferPlanOut, latest_plan, transfer_plan

router = APIRouter(prefix="/api/v1/transfers", tags=["Stock Transfers"])


@router.get("", response_model=TransferPlanOut, summary="Transfers that cover store needs from other stores' surplus")
def get_transfers(
    db: Annotated[Session, Depends(get_db)],
    plan_id: Annotated[int | None, Query(description="Inventory plan; default the latest")] = None,
    min_units: Annotated[int, Query(ge=1, le=1000)] = 2,
    store: Annotated[str | None, Query(max_length=32, description="Only transfers from or to this store")] = None,
) -> TransferPlanOut:
    if plan_id is None:
        plan = latest_plan(db)
        if plan is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No inventory plan yet. Build one with POST /api/v1/inventory/plans.")
    else:
        plan = db.get(InventoryPlan, plan_id)
        if plan is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Inventory plan {plan_id} not found")
    return transfer_plan(db, plan, min_units, store)


TRANSFER_COLUMNS = [
    "sku", "product", "from_store", "from_store_name", "to_store", "to_store_name", "units", "value",
    "same_region", "receiver_status", "receiver_days_of_cover", "receiver_days_of_cover_after",
    "receiver_remaining_order", "data_source",
]


@router.get(
    "/export.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {}}, "description": "Suggested transfers as CSV"}},
    summary="Download the suggested transfers as CSV",
)
def download_transfers(
    db: Annotated[Session, Depends(get_db)],
    plan_id: Annotated[int | None, Query(description="Inventory plan; default the latest")] = None,
    min_units: Annotated[int, Query(ge=1, le=1000)] = 2,
    store: Annotated[str | None, Query(max_length=32, description="Only transfers from or to this store")] = None,
) -> Response:
    result = get_transfers(db, plan_id, min_units, store)
    rows = (
        [
            t.sku, t.product_name, t.from_store, t.from_store_name, t.to_store, t.to_store_name, t.units, t.value,
            t.same_region, t.receiver_status, t.receiver_days_of_cover, t.receiver_days_of_cover_after,
            t.receiver_remaining_order, result.data_source,
        ]
        for t in result.transfers
    )
    return csv_response(f"shelfmind-transfers-plan-{result.plan_id}-{result.as_of}.csv", TRANSFER_COLUMNS, rows)
