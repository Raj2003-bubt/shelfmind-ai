"""
Read-only master-data endpoints and a summary of what data is loaded.
"""
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import (
    Category,
    ImportBatch,
    InventorySnapshot,
    Product,
    SalesRecord,
    Store,
    Supplier,
)
from app.schemas import CategoryOut, DataSummary, Page, ProductOut, StoreOut, SupplierOut

router = APIRouter(prefix="/api/v1", tags=["Master Data"])

Limit = Annotated[int, Query(ge=1, le=500)]
Offset = Annotated[int, Query(ge=0)]


def _like(term: str) -> str:
    escaped = term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


@router.get("/stores", response_model=Page[StoreOut], summary="List stores")
def list_stores(
    db: Annotated[Session, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=100)] = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> Page[StoreOut]:
    stmt = select(Store)
    if search:
        pattern = _like(search)
        stmt = stmt.where(or_(Store.code.ilike(pattern, escape="\\"), Store.name.ilike(pattern, escape="\\")))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    items = db.scalars(stmt.order_by(Store.code).limit(limit).offset(offset)).all()
    return Page[StoreOut](items=[StoreOut.model_validate(s) for s in items], total=total, limit=limit, offset=offset)


@router.get("/suppliers", response_model=Page[SupplierOut], summary="List suppliers")
def list_suppliers(
    db: Annotated[Session, Depends(get_db)], limit: Limit = 100, offset: Offset = 0
) -> Page[SupplierOut]:
    total = db.scalar(select(func.count()).select_from(Supplier)) or 0
    items = db.scalars(select(Supplier).order_by(Supplier.code).limit(limit).offset(offset)).all()
    return Page[SupplierOut](
        items=[SupplierOut.model_validate(s) for s in items], total=total, limit=limit, offset=offset
    )


@router.get("/categories", response_model=list[CategoryOut], summary="List product categories")
def list_categories(db: Annotated[Session, Depends(get_db)]) -> list[CategoryOut]:
    rows = db.execute(
        select(Category.id, Category.name, func.count(Product.id))
        .outerjoin(Product, Product.category_id == Category.id)
        .group_by(Category.id, Category.name)
        .order_by(Category.name)
    ).all()
    return [CategoryOut(id=i, name=n, products=c) for i, n, c in rows]


@router.get("/products", response_model=Page[ProductOut], summary="List products (SKUs)")
def list_products(
    db: Annotated[Session, Depends(get_db)],
    search: Annotated[str | None, Query(max_length=100, description="Matches SKU or name")] = None,
    category: Annotated[str | None, Query(max_length=120)] = None,
    limit: Limit = 100,
    offset: Offset = 0,
) -> Page[ProductOut]:
    stmt = select(Product).outerjoin(Category, Product.category_id == Category.id)
    if search:
        pattern = _like(search)
        stmt = stmt.where(or_(Product.sku.ilike(pattern, escape="\\"), Product.name.ilike(pattern, escape="\\")))
    if category:
        stmt = stmt.where(func.lower(Category.name) == category.lower())
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(Product.sku).limit(limit).offset(offset)).unique().all()
    items = [
        ProductOut(
            id=p.id,
            sku=p.sku,
            name=p.name,
            category=p.category.name if p.category else None,
            supplier_code=p.supplier.code if p.supplier else None,
            unit_cost=p.unit_cost,
            unit_price=p.unit_price,
            is_active=p.is_active,
        )
        for p in rows
    ]
    return Page[ProductOut](items=items, total=total, limit=limit, offset=offset)


@router.get("/data/summary", response_model=DataSummary, summary="What data is loaded")
def data_summary(db: Annotated[Session, Depends(get_db)]) -> DataSummary:
    def count(model) -> int:
        return db.scalar(select(func.count()).select_from(model)) or 0

    dmin, dmax = db.execute(select(func.min(SalesRecord.sales_date), func.max(SalesRecord.sales_date))).one()

    def has_rows(synthetic: bool) -> bool:
        def from_batches(model) -> bool:
            return bool(
                db.scalar(
                    select(
                        exists().where(
                            model.import_batch_id == ImportBatch.id,
                            ImportBatch.is_synthetic.is_(synthetic),
                        )
                    )
                )
            )

        return from_batches(SalesRecord) or from_batches(InventorySnapshot)

    return DataSummary(
        stores=count(Store),
        suppliers=count(Supplier),
        categories=count(Category),
        products=count(Product),
        sales_records=count(SalesRecord),
        inventory_snapshots=count(InventorySnapshot),
        sales_date_min=dmin.isoformat() if dmin else None,
        sales_date_max=dmax.isoformat() if dmax else None,
        contains_synthetic_data=has_rows(True),
        contains_real_data=has_rows(False),
    )
