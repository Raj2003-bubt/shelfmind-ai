"""
Forecast runs and their results.

A ForecastRun records the request (horizon, filters, models), the data it was
trained on (period and synthetic/real record counts) and run-level accuracy.
Each store x SKU series gets one ForecastSeries row (the model selected for it
and that model's backtest accuracy), one ForecastModelScore row per evaluated
model, and one ForecastPoint per forecast day.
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


class ForecastRun(Base):
    __tablename__ = "forecast_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    duration_ms: Mapped[int | None] = mapped_column(Integer)

    # Request
    horizon_days: Mapped[int] = mapped_column(Integer, nullable=False)
    backtest_folds_requested: Mapped[int] = mapped_column(Integer, nullable=False)
    models: Mapped[list] = mapped_column(JSON, nullable=False)
    filters: Mapped[dict] = mapped_column(JSON, nullable=False)

    # Data used
    history_start: Mapped[date | None] = mapped_column(Date)
    history_end: Mapped[date | None] = mapped_column(Date)
    forecast_start: Mapped[date | None] = mapped_column(Date)
    forecast_end: Mapped[date | None] = mapped_column(Date)
    records: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    synthetic_records: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    real_records: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    unknown_source_records: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    data_source: Mapped[str] = mapped_column(String(16), default="none", nullable=False)

    # Results
    series_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    backtest_folds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    interval_level: Mapped[float | None] = mapped_column(Float)
    interval_coverage: Mapped[float | None] = mapped_column(Float)
    gbm_trained: Mapped[bool | None] = mapped_column()
    message: Mapped[str | None] = mapped_column(Text)

    series: Mapped[list["ForecastSeries"]] = relationship(
        back_populates="run", cascade="all, delete-orphan", passive_deletes=True
    )


class ForecastSeries(Base):
    __tablename__ = "forecast_series"
    __table_args__ = (UniqueConstraint("run_id", "store_id", "product_id"),)

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    run_id: Mapped[int] = mapped_column(
        ForeignKey("forecast_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id", ondelete="RESTRICT"), nullable=False)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), nullable=False)

    selected_model: Mapped[str] = mapped_column(String(32), nullable=False)
    selection_reason: Mapped[str] = mapped_column(String(32), nullable=False)
    observed_days: Mapped[int] = mapped_column(Integer, nullable=False)
    intermittent: Mapped[bool] = mapped_column(nullable=False, default=False)
    history_mean_28: Mapped[float | None] = mapped_column(Float)
    forecast_total: Mapped[float] = mapped_column(Float, nullable=False)
    has_interval: Mapped[bool] = mapped_column(nullable=False, default=False)

    # Backtest accuracy of the selected model (optimistic: selection used the same folds).
    mae: Mapped[float | None] = mapped_column(Float)
    wape: Mapped[float | None] = mapped_column(Float)
    bias: Mapped[float | None] = mapped_column(Float)
    mase: Mapped[float | None] = mapped_column(Float)

    run: Mapped[ForecastRun] = relationship(back_populates="series")
    scores: Mapped[list["ForecastModelScore"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True
    )
    points: Mapped[list["ForecastPoint"]] = relationship(
        cascade="all, delete-orphan", passive_deletes=True, order_by="ForecastPoint.forecast_date"
    )


class ForecastModelScore(Base):
    __tablename__ = "forecast_model_scores"
    __table_args__ = (UniqueConstraint("series_id", "model"),)

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    series_id: Mapped[int] = mapped_column(
        ForeignKey("forecast_series.id", ondelete="CASCADE"), nullable=False, index=True
    )
    model: Mapped[str] = mapped_column(String(32), nullable=False)
    n_points: Mapped[int] = mapped_column(Integer, nullable=False)
    abs_error: Mapped[float] = mapped_column(Float, nullable=False)
    sq_error: Mapped[float] = mapped_column(Float, nullable=False)
    error: Mapped[float] = mapped_column(Float, nullable=False)
    actual: Mapped[float] = mapped_column(Float, nullable=False)
    mae: Mapped[float | None] = mapped_column(Float)
    rmse: Mapped[float | None] = mapped_column(Float)
    wape: Mapped[float | None] = mapped_column(Float)
    bias: Mapped[float | None] = mapped_column(Float)
    mase: Mapped[float | None] = mapped_column(Float)


class ForecastPoint(Base):
    __tablename__ = "forecast_points"
    __table_args__ = (UniqueConstraint("series_id", "forecast_date"),)

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    series_id: Mapped[int] = mapped_column(
        ForeignKey("forecast_series.id", ondelete="CASCADE"), nullable=False, index=True
    )
    forecast_date: Mapped[date] = mapped_column(Date, nullable=False)
    forecast: Mapped[float] = mapped_column(Float, nullable=False)
    lower: Mapped[float | None] = mapped_column(Float)
    upper: Mapped[float | None] = mapped_column(Float)
