"""Request and response schemas for the inventory optimisation API."""
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

DataSource = Literal["none", "synthetic", "real", "mixed"]
Status = Literal[
    "stockout", "below_reorder_point", "order_due", "healthy", "overstock", "no_demand", "no_snapshot"
]


class ServiceLevels(BaseModel):
    """Target cycle service level per ABC class (probability of no stockout per replenishment cycle)."""

    A: float = Field(0.98, ge=0.5, le=0.999)
    B: float = Field(0.95, ge=0.5, le=0.999)
    C: float = Field(0.90, ge=0.5, le=0.999)


class InventoryPlanRequest(BaseModel):
    forecast_run_id: int | None = Field(None, description="Default: the latest completed forecast run")
    service_levels: ServiceLevels = Field(default_factory=ServiceLevels)
    review_period_days: int = Field(7, ge=1, le=28, description="Days between ordering reviews")
    excess_days: int = Field(30, ge=7, le=365, description="Stock above the order-up-to level by more than this many days of demand is overstock")
    default_lead_time_days: float = Field(7, ge=0, le=180, description="Used when a product has no supplier lead time")
    abc_window_days: int = Field(90, ge=28, le=365, description="Revenue window for ABC classes")


class InventoryPlanOut(BaseModel):
    id: int
    created_at: datetime
    forecast_run_id: int
    params: dict
    as_of: date
    snapshot_date_min: date | None
    snapshot_date_max: date | None
    data_source: DataSource = Field(description="Source of the sales history behind the forecast")
    inventory_data_source: DataSource = Field(description="Source of the inventory snapshots used")
    item_count: int
    status_counts: dict[str, int]
    inventory_value: float | None
    recommended_order_units: int
    recommended_order_value: float | None
    excess_value: float | None
    message: str | None

    model_config = {"from_attributes": True}


class GroupSummary(BaseModel):
    key: str
    name: str
    items: int
    status_counts: dict[str, int]
    inventory_value: float | None
    recommended_order_units: int
    recommended_order_value: float | None
    excess_value: float | None


class InventoryPlanDetail(InventoryPlanOut):
    by_store: list[GroupSummary]
    by_abc: list[GroupSummary]
    notes: list[str]


class InventoryPlanItemOut(BaseModel):
    id: int
    store_code: str
    store_name: str
    sku: str
    product_name: str
    category: str | None
    supplier_code: str | None
    forecast_series_id: int | None
    status: Status
    flags: list[str]
    abc_class: str
    service_level: float
    z: float
    lead_time_days: float
    lead_time_std_days: float
    review_period_days: int
    avg_daily_forecast: float
    error_std: float
    snapshot_date: date | None
    snapshot_on_hand: int | None
    sales_since_snapshot: int | None
    on_hand: float | None
    on_order: int
    unit_cost: float | None
    demand_lead_time: float
    demand_protection: float
    safety_stock_lead_time: float
    safety_stock: float
    reorder_point: float
    order_up_to: float
    inventory_position: float | None
    days_of_cover: float | None
    recommended_order_qty: int
    recommended_order_value: float | None
    excess_units: float
    excess_value: float | None
    inventory_value: float | None


class PolicyFigures(BaseModel):
    """The calculated part of a plan item, for comparing a what-if with the plan."""

    service_level: float
    lead_time_days: float
    lead_time_std_days: float
    review_period_days: int
    avg_daily_forecast: float
    error_std: float
    safety_stock_lead_time: float
    safety_stock: float
    reorder_point: float
    order_up_to: float
    recommended_order_qty: int
    recommended_order_value: float | None
    days_of_cover: float | None
    status: Status


class WhatIfOut(BaseModel):
    item_id: int
    plan: PolicyFigures = Field(description="Figures stored in the plan")
    what_if: PolicyFigures = Field(description="Figures recalculated with the requested inputs (not saved)")
    flags: list[str]
