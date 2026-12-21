"""
Data ingestion endpoints: upload CSV/XLSX files and inspect import history.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, File, HTTPException, Path, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.deps import require_role
from app.core.config import get_settings
from app.db.session import get_db
from app.ingestion.rows import ENTITY_SPECS
from app.ingestion.service import DuplicatePolicy, run_import
from app.models import ImportBatch, ImportRowError
from app.schemas import (
    EntityColumns,
    ImportBatchDetail,
    ImportBatchOut,
    ImportRowErrorOut,
    Page,
)

router = APIRouter(prefix="/api/v1/imports", tags=["Data Ingestion"])

EntityName = Annotated[
    str,
    Path(description="One of: " + ", ".join(ENTITY_SPECS), examples=["sales"]),
]
PREVIEW_ERRORS = 50


def _check_entity(entity: str) -> None:
    if entity not in ENTITY_SPECS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"Unknown entity '{entity}'. Use one of: {', '.join(ENTITY_SPECS)}.",
        )


def _detail(db: Session, batch: ImportBatch) -> ImportBatchDetail:
    count = db.scalar(
        select(func.count()).select_from(ImportRowError).where(ImportRowError.batch_id == batch.id)
    )
    preview = db.scalars(
        select(ImportRowError)
        .where(ImportRowError.batch_id == batch.id)
        .order_by(ImportRowError.row_number, ImportRowError.id)
        .limit(PREVIEW_ERRORS)
    ).all()
    return ImportBatchDetail(
        **ImportBatchOut.model_validate(batch).model_dump(),
        error_count=count or 0,
        errors_preview=[ImportRowErrorOut.model_validate(e) for e in preview],
    )


@router.get("/entities", response_model=list[EntityColumns], summary="Importable entities and their columns")
def list_entities() -> list[EntityColumns]:
    return [
        EntityColumns(
            entity=s.name,
            required=list(s.required),
            optional=list(s.optional),
            natural_key=list(s.key),
            aliases=s.aliases,
        )
        for s in ENTITY_SPECS.values()
    ]


@router.post(
    "/{entity}",
    dependencies=[Depends(require_role("analyst"))],
    response_model=ImportBatchDetail,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a CSV or XLSX file",
    description=(
        "Validates the file row by row and saves the valid rows. Every upload is recorded "
        "as an import batch, including rejected files. Check `status` in the response: "
        "`completed`, `completed_with_errors` or `failed`. Import order matters: "
        "suppliers → products, stores → sales and inventory."
    ),
)
async def upload(
    entity: EntityName,
    file: Annotated[UploadFile, File(description="CSV (UTF-8) or XLSX file with a header row")],
    db: Annotated[Session, Depends(get_db)],
    duplicate_policy: Annotated[
        DuplicatePolicy,
        Query(description="What to do when a row's key already exists in the database"),
    ] = DuplicatePolicy.SKIP,
    is_synthetic: Annotated[
        bool, Query(description="Mark this batch as synthetic sample data, not real business data")
    ] = False,
    allow_duplicate_file: Annotated[
        bool, Query(description="Allow re-importing a byte-identical file")
    ] = False,
) -> ImportBatchDetail:
    _check_entity(entity)
    limit = get_settings().max_upload_bytes
    content = await file.read(limit + 1)
    if len(content) > limit:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"File is larger than the {limit // (1024 * 1024)} MB limit.",
        )
    batch = run_import(
        db,
        entity=entity,
        filename=file.filename or "upload",
        content=content,
        duplicate_policy=duplicate_policy,
        is_synthetic=is_synthetic,
        allow_duplicate_file=allow_duplicate_file,
    )
    return _detail(db, batch)


@router.get("", response_model=Page[ImportBatchOut], summary="Import history")
def list_batches(
    db: Annotated[Session, Depends(get_db)],
    entity: Annotated[str | None, Query(description="Filter by entity")] = None,
    status_filter: Annotated[str | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[ImportBatchOut]:
    stmt = select(ImportBatch)
    if entity:
        stmt = stmt.where(ImportBatch.entity_type == entity)
    if status_filter:
        stmt = stmt.where(ImportBatch.status == status_filter)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(stmt.order_by(ImportBatch.id.desc()).limit(limit).offset(offset)).all()
    return Page[ImportBatchOut](
        items=[ImportBatchOut.model_validate(b) for b in items], total=total, limit=limit, offset=offset
    )


@router.get("/{batch_id:int}", response_model=ImportBatchDetail, summary="One import batch")
def get_batch(batch_id: int, db: Annotated[Session, Depends(get_db)]) -> ImportBatchDetail:
    batch = db.get(ImportBatch, batch_id)
    if batch is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Import batch {batch_id} not found.")
    return _detail(db, batch)


@router.get(
    "/{batch_id:int}/errors", response_model=Page[ImportRowErrorOut], summary="Row errors of a batch"
)
def get_batch_errors(
    batch_id: int,
    db: Annotated[Session, Depends(get_db)],
    limit: Annotated[int, Query(ge=1, le=1000)] = 200,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[ImportRowErrorOut]:
    if db.get(ImportBatch, batch_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Import batch {batch_id} not found.")
    base = select(ImportRowError).where(ImportRowError.batch_id == batch_id)
    total = db.scalar(select(func.count()).select_from(base.subquery())) or 0
    items = db.scalars(
        base.order_by(ImportRowError.row_number, ImportRowError.id).limit(limit).offset(offset)
    ).all()
    return Page[ImportRowErrorOut](
        items=[ImportRowErrorOut.model_validate(e) for e in items], total=total, limit=limit, offset=offset
    )
