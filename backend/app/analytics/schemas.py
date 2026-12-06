"""Response schemas for the analytics API."""
from datetime import date
from typing import Literal

from pydantic import BaseModel, Field


class DataScope(BaseModel):
    """Describes exactly which data an analytics answer was computed from."""

    start: date
    end: date
    days: int
    store_codes: list[str]
    skus: list[str]
    category: str | None
    records: int = Field(description="Daily sales records (store x SKU x day) in scope")
    synthetic_records: int
    real_records: int
    unknown_source_records: int
    data_source: Literal["none", "synthetic", "real", "mixed"]


class PeriodTotals(BaseModel):
    start: date
    end: date
    units: int
    revenue: float
    records: int
    active_skus: int
    active_stores: int
    days_with_data: int
    avg_daily_units: float
    promo_unit_share: float | None


class SalesSummary(BaseModel):
    scope: DataScope
    current: PeriodTotals
    previous: PeriodTotals
    units_change_pct: float | None
    revenue_change_pct: float | None


class TimeseriesPoint(BaseModel):
    period_start: date
    period_end: date
    days_in_period: int
    days_with_data: int
    is_partial: bool = Field(description="True when the bucket is cut short by the selected period")
    units: int | None
    revenue: float | None
    promo_units: int | None
    avg_daily_units: float | None
    sma: float | None = Field(description="Trailing simple moving average of daily units (day granularity)")
    ema: float | None = Field(description="Exponential moving average of daily units (day granularity)")


class SalesTimeseries(BaseModel):
    scope: DataScope
    granularity: Literal["day", "week", "month"]
    ma_window: int
    points: list[TimeseriesPoint]


class ProductPerformance(BaseModel):
    rank: int
    sku: str
    name: str
    category: str | None
    units: int
    revenue: float
    unit_share: float
    revenue_share: float
    days_with_sales: int
    days_observed: int
    avg_daily_units: float = Field(description="Units / calendar days in the period")
    first_sale: date | None
    last_sale: date | None
    abc_class: str
    cumulative_share: float
    velocity_class: str
    cv: float | None = Field(description="Coefficient of variation of daily units (observed days)")
    xyz_class: str | None
    trend_direction: str
    trend_pct_per_30_days: float | None


class AbcClassSummary(BaseModel):
    abc_class: str
    skus: int
    sku_share: float
    value_share: float


class ProductPerformanceReport(BaseModel):
    scope: DataScope
    abc_metric: Literal["revenue", "units"]
    a_threshold: float
    b_threshold: float
    velocity_fast_min: float | None
    velocity_slow_max: float | None
    abc_summary: list[AbcClassSummary]
    total: int
    limit: int
    offset: int
    items: list[ProductPerformance]


class GroupPerformance(BaseModel):
    key: str
    name: str
    units: int
    revenue: float
    unit_share: float
    revenue_share: float
    avg_daily_units: float
    skus_sold: int
    records: int


class GroupPerformanceReport(BaseModel):
    scope: DataScope
    group_by: Literal["store", "category"]
    items: list[GroupPerformance]


class SeasonalIndex(BaseModel):
    key: int
    label: str
    days_observed: int
    avg_daily_units: float | None
    index: float | None = Field(description="avg_daily_units / overall average daily units")


class PromoEffect(BaseModel):
    promo_records: int
    non_promo_records: int
    avg_units_promo: float | None
    avg_units_non_promo: float | None
    uplift_ratio: float | None
    note: str


class SeasonalityReport(BaseModel):
    scope: DataScope
    overall_avg_daily_units: float | None
    weekday: list[SeasonalIndex]
    month: list[SeasonalIndex]
    month_coverage_note: str
    promotion: PromoEffect
