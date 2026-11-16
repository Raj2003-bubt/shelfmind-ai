"""
Health-check router.
GET /health — returns service liveness status.
"""
from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    project: str


@router.get("/health", response_model=HealthResponse, summary="Health Check")
async def health_check() -> HealthResponse:
    """Returns the current liveness status of the ShelfMind AI API."""
    return HealthResponse(status="ok", project="ShelfMind AI")
