"""
Inventory plans: replenishment recommendations computed from a forecast run,
the latest inventory snapshots and supplier lead times.

A plan stores its parameters and inputs so every recommendation can be
explained and reproduced; each store x SKU gets one InventoryPlanItem.
"""
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, BigIntPK


class InventoryPlan(Base):
    __tablename__ = "inventory_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    forecast_run_id: Mapped[int] = mapped_column(
        ForeignKey("forecast_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    params: Mapped[dict] = mapped_column(JSON, nullable=False)

    # Inputs
    as_of: Mapped[date] = mapped_column(Date, nullable=False)  # last day of sales history
    snapshot_date_min: Mapped[date | None] = mapped_column(Date)
    snapshot_date_max: Mapped[date | None] = mapped_column(Date)
    data_source: Mapped[str] = mapped_column(String(16), nullable=False)
    inventory_data_source: Mapped[str] = mapped_column(String(16), nullable=False)

    # Results
    item_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    status_counts: Mapped[dict] = mapped_column(JSON, nullable=False)
    inventory_value: Mapped[float | None] = mapped_column(Float)
    recommended_order_units: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    recommended_order_value: Mapped[float | None] = mapped_column(Float)
    excess_value: Mapped[float | None] = mapped_column(Float)
    message: Mapped[str | None] = mapped_column(Text)

    items: Mapped[list["InventoryPlanItem"]] = relationship(
        back_populates="plan", cascade="all, delete-orphan", passive_deletes=True
    )


class InventoryPlanItem(Base):
    __tablename__ = "inventory_plan_items"
    __table_args__ = (UniqueConstraint("plan_id", "store_id", "product_id"),)

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    plan_id: Mapped[int] = mapped_column(
        ForeignKey("inventory_plans.id", ondelete="CASCADE"), nullable=False, index=True
    )
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), nullable=False)
    forecast_series_id: Mapped[int | None] = mapped_column(
        ForeignKey("forecast_series.id", ondelete="SET NULL")
    )

    status: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    flags: Mapped[list] = mapped_column(JSON, nullable=False)
    abc_class: Mapped[str] = mapped_column(String(1), nullable=False)
    service_level: Mapped[float] = mapped_column(Float, nullable=False)
    z: Mapped[float] = mapped_column(Float, nullable=False)

    # Inputs
    lead_time_days: Mapped[float] = mapped_column(Float, nullable=False)
    lead_time_std_days: Mapped[float] = mapped_column(Float, nullable=False)
    review_period_days: Mapped[int] = mapped_column(Integer, nullable=False)
    avg_daily_forecast: Mapped[float] = mapped_column(Float, nullable=False)
    error_std: Mapped[float] = mapped_column(Float, nullable=False)
    snapshot_date: Mapped[date | None] = mapped_column(Date)
    snapshot_on_hand: Mapped[int | None] = mapped_column(Integer)
    sales_since_snapshot: Mapped[int | None] = mapped_column(Integer)
    on_hand: Mapped[float | None] = mapped_column(Float)  # estimated as of the plan date
    on_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    unit_cost: Mapped[float | None] = mapped_column(Float)

    # Results
    demand_lead_time: Mapped[float] = mapped_column(Float, nullable=False)
    demand_protection: Mapped[float] = mapped_column(Float, nullable=False)
    safety_stock_lead_time: Mapped[float] = mapped_column(Float, nullable=False)
    safety_stock: Mapped[float] = mapped_column(Float, nullable=False)
    reorder_point: Mapped[float] = mapped_column(Float, nullable=False)
    order_up_to: Mapped[float] = mapped_column(Float, nullable=False)
    inventory_position: Mapped[float | None] = mapped_column(Float)
    days_of_cover: Mapped[float | None] = mapped_column(Float)
    recommended_order_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recommended_order_value: Mapped[float | None] = mapped_column(Float)
    excess_units: Mapped[float] = mapped_column(Float, nullable=False, default=0)
    excess_value: Mapped[float | None] = mapped_column(Float)
    inventory_value: Mapped[float | None] = mapped_column(Float)

    plan: Mapped[InventoryPlan] = relationship(back_populates="items")
