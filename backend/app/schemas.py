"""
API response schemas (Pydantic v2).
"""
from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Page[T](BaseModel):
    items: list[T]
    total: int
    limit: int
    offset: int


# --- Imports ---------------------------------------------------------------


class ImportRowErrorOut(ORMModel):
    row_number: int
    column: str | None
    error_code: str
    message: str
    raw_value: str | None


class ImportBatchOut(ORMModel):
    id: int
    entity_type: str
    file_name: str
    file_sha256: str
    file_size_bytes: int
    status: str
    duplicate_policy: str
    is_synthetic: bool
    rows_total: int
    rows_inserted: int
    rows_updated: int
    rows_skipped_existing: int
    rows_duplicate_in_file: int
    rows_rejected: int
    message: str | None
    started_at: datetime
    finished_at: datetime | None


class ImportBatchDetail(ImportBatchOut):
    error_count: int
    errors_preview: list[ImportRowErrorOut]


class EntityColumns(BaseModel):
    entity: str
    required: list[str]
    optional: list[str]
    natural_key: list[str]
    aliases: dict[str, str]


# --- Master data -------------------------------------------------------------


class StoreOut(ORMModel):
    id: int
    code: str
    name: str
    city: str | None
    region: str | None
    is_active: bool


class CategoryOut(BaseModel):
    id: int
    name: str
    products: int


class SupplierOut(ORMModel):
    id: int
    code: str
    name: str
    lead_time_days: int | None
    lead_time_std_days: float | None


class ProductOut(BaseModel):
    id: int
    sku: str
    name: str
    category: str | None
    supplier_code: str | None
    unit_cost: Decimal | None
    unit_price: Decimal | None
    is_active: bool


class DataSummary(BaseModel):
    stores: int
    suppliers: int
    categories: int
    products: int
    sales_records: int
    inventory_snapshots: int
    sales_date_min: str | None
    sales_date_max: str | None
    # True when any loaded sales or inventory row came from a synthetic batch.
    contains_synthetic_data: bool
    # True when any loaded sales or inventory row came from a non-synthetic batch.
    contains_real_data: bool
