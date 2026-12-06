"""
Fact tables: daily sales and inventory snapshots.

Grain decisions (see docs/database-schema.md, ADR-008):
- sales_records: one row per store x product x calendar day.
- inventory_snapshots: one row per store x product x snapshot date.
"""
from datetime import date
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, BigIntPK, TimestampMixin


class SalesRecord(TimestampMixin, Base):
    __tablename__ = "sales_records"
    __table_args__ = (
        UniqueConstraint("store_id", "product_id", "sales_date"),
        CheckConstraint("units_sold >= 0", name="units_sold_non_negative"),
        CheckConstraint("revenue IS NULL OR revenue >= 0", name="revenue_non_negative"),
        Index("ix_sales_records_product_date", "product_id", "sales_date"),
        Index("ix_sales_records_date", "sales_date"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    store_id: Mapped[int] = mapped_column(
        ForeignKey("stores.id", ondelete="RESTRICT"), nullable=False
    )
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    sales_date: Mapped[date] = mapped_column(Date, nullable=False)
    units_sold: Mapped[int] = mapped_column(Integer, nullable=False)
    revenue: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    on_promotion: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    import_batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("import_batches.id", ondelete="SET NULL"), index=True
    )


class InventorySnapshot(TimestampMixin, Base):
    __tablename__ = "inventory_snapshots"
    __table_args__ = (
        UniqueConstraint("store_id", "product_id", "snapshot_date"),
        CheckConstraint("on_hand >= 0", name="on_hand_non_negative"),
        CheckConstraint("on_order >= 0", name="on_order_non_negative"),
        Index("ix_inventory_snapshots_product_date", "product_id", "snapshot_date"),
    )

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    store_id: Mapped[int] = mapped_column(
        ForeignKey("stores.id", ondelete="RESTRICT"), nullable=False
    )
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="RESTRICT"), nullable=False
    )
    snapshot_date: Mapped[date] = mapped_column(Date, nullable=False)
    on_hand: Mapped[int] = mapped_column(Integer, nullable=False)
    on_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    import_batch_id: Mapped[int | None] = mapped_column(
        ForeignKey("import_batches.id", ondelete="SET NULL"), index=True
    )
