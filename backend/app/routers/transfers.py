"""
Stock transfer recommendations between stores, computed from an inventory plan.
Methodology: docs/transfer-methodology.md.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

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
