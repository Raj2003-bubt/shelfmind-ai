"""
Health-check router.
GET /health     — service liveness (no dependencies).
GET /health/db  — database connectivity and migration revision.
"""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.db.session import get_db

router = APIRouter()


class HealthResponse(BaseModel):
    status: str
    project: str


class DatabaseHealth(BaseModel):
    status: str  # "ok" or "unavailable"
    dialect: str | None = None
    migration_revision: str | None = None
    detail: str | None = None


@router.get("/health", response_model=HealthResponse, summary="Health Check")
async def health_check() -> HealthResponse:
    """Returns the current liveness status of the ShelfMind AI API."""
    return HealthResponse(status="ok", project="ShelfMind AI")


@router.get("/health/db", response_model=DatabaseHealth, summary="Database Health")
def database_health(db: Annotated[Session, Depends(get_db)]) -> DatabaseHealth:
    """Checks that the database answers and reports the applied Alembic revision."""
    try:
        db.execute(text("SELECT 1"))
        dialect = db.get_bind().dialect.name
        try:
            revision = db.execute(text("SELECT version_num FROM alembic_version")).scalar()
        except SQLAlchemyError:
            db.rollback()
            revision = None
        return DatabaseHealth(status="ok", dialect=dialect, migration_revision=revision)
    except SQLAlchemyError:
        # Do not echo driver errors: they can contain host names or user names.
        return DatabaseHealth(status="unavailable", detail="Database connection failed.")
