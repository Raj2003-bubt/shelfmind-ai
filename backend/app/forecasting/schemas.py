"""Request and response schemas for the forecasting API."""
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.forecasting.models import ALL_MODELS

DataSource = Literal["none", "synthetic", "real", "mixed"]


class ModelInfo(BaseModel):
    key: str
    name: str
    description: str


class ForecastRunRequest(BaseModel):
    horizon_days: int = Field(28, ge=7, le=90, description="Days to forecast after the last day with data")
    backtest_folds: int = Field(3, ge=1, le=6, description="Rolling-origin backtest windows, each `horizon_days` long")
    store_codes: list[str] = Field(default_factory=list, max_length=500)
    skus: list[str] = Field(default_factory=list, max_length=5000)
    category: str | None = Field(None, max_length=120)
    models: list[str] = Field(default_factory=lambda: list(ALL_MODELS), min_length=1)

    @field_validator("models")
    @classmethod
    def known_models(cls, value: list[str]) -> list[str]:
        unknown = sorted(set(value) - set(ALL_MODELS))
        if unknown:
            raise ValueError(f"Unknown model(s): {', '.join(unknown)}. Available: {', '.join(ALL_MODELS)}")
        return [m for m in ALL_MODELS if m in value]


class ForecastRunOut(BaseModel):
    id: int
    status: Literal["running", "completed", "failed"]
    created_at: datetime
    finished_at: datetime | None
    duration_ms: int | None
    horizon_days: int
    backtest_folds_requested: int
    backtest_folds: int
    models: list[str]
    filters: dict
    history_start: date | None
    history_end: date | None
    forecast_start: date | None
    forecast_end: date | None
    records: int
    synthetic_records: int
    real_records: int
    unknown_source_records: int
    data_source: DataSource
    series_count: int
    interval_level: float | None
    interval_coverage: float | None = Field(
        description="Share of backtest actuals inside intervals built from the other folds' errors"
    )
    gbm_trained: bool | None
    message: str | None

    model_config = {"from_attributes": True}


class ModelLeaderboardRow(BaseModel):
    model: str
    name: str
    series_evaluated: int
    points: int
    mae: float | None
    rmse: float | None
    wape: float | None = Field(description="Sum of absolute errors / sum of actual units, pooled over series")
    bias: float | None = Field(description="(Sum of forecasts - sum of actuals) / sum of actuals")
    mase_median: float | None = Field(description="Median over series of MAE / in-sample seasonal-naive MAE")
    skill_vs_seasonal_naive: float | None = Field(description="1 - WAPE / WAPE of seasonal naive")
    series_selected: int


class SelectedAccuracy(BaseModel):
    """Backtest accuracy of the per-series selected models. Optimistic: chosen on the same folds."""

    series_evaluated: int
    wape: float | None
    bias: float | None
    note: str


class ForecastRunDetail(ForecastRunOut):
    leaderboard: list[ModelLeaderboardRow]
    selected_accuracy: SelectedAccuracy | None
    history_avg_daily_units_28: float | None = Field(description="Recorded units per day, last 28 days of history")
    forecast_avg_daily_units: float | None
    forecast_total_units: float | None
    intermittent_series: int
    series_without_interval: int
    notes: list[str]


class ForecastSeriesOut(BaseModel):
    id: int
    store_code: str
    store_name: str
    sku: str
    product_name: str
    category: str | None
    selected_model: str
    selection_reason: str
    observed_days: int
    intermittent: bool
    history_mean_28: float | None
    forecast_total: float
    forecast_avg_daily: float
    has_interval: bool
    mae: float | None
    wape: float | None
    bias: float | None
    mase: float | None


class ModelScoreOut(BaseModel):
    model: str
    name: str
    n_points: int
    mae: float | None
    rmse: float | None
    wape: float | None
    bias: float | None
    mase: float | None
    selected: bool


class HistoryPoint(BaseModel):
    date: date
    units: float | None = Field(description="Recorded units; null when there is no record for the day")


class ForecastPointOut(BaseModel):
    date: date
    forecast: float
    lower: float | None
    upper: float | None


class ForecastSeriesDetail(BaseModel):
    run_id: int
    series: ForecastSeriesOut
    interval_level: float | None
    scores: list[ModelScoreOut]
    history: list[HistoryPoint]
    forecast: list[ForecastPointOut]


class TotalsPoint(BaseModel):
    date: date
    units: float | None


class ForecastTotals(BaseModel):
    run_id: int
    series_count: int
    history: list[TotalsPoint] = Field(description="Recorded units per day across the run's series")
    forecast: list[TotalsPoint] = Field(description="Sum of the series forecasts per day")
    note: str
