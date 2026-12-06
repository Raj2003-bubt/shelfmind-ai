"""
Pure statistical helpers for sales analytics. No database access here, so every
formula can be unit-tested directly. Formulas are documented in
docs/analytics-methodology.md.
"""
from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Moving averages
# ---------------------------------------------------------------------------


def trailing_sma(values: Sequence[float | None], window: int) -> list[float | None]:
    """Trailing simple moving average.

    Missing values (None) are skipped. A point gets a value only when at least half
    of its window has data, so a single observation is never presented as an average.
    """
    if window < 1:
        raise ValueError("window must be >= 1")
    out: list[float | None] = []
    min_points = math.ceil(window / 2)
    for i in range(len(values)):
        chunk = [v for v in values[max(0, i - window + 1) : i + 1] if v is not None]
        out.append(sum(chunk) / len(chunk) if len(chunk) >= min_points else None)
    return out


def ema(values: Sequence[float | None], window: int) -> list[float | None]:
    """Exponential moving average with alpha = 2 / (window + 1).

    Seeded with the first observed value; missing values carry the previous EMA forward.
    """
    if window < 1:
        raise ValueError("window must be >= 1")
    alpha = 2 / (window + 1)
    out: list[float | None] = []
    current: float | None = None
    for v in values:
        if v is not None:
            current = v if current is None else alpha * v + (1 - alpha) * current
        out.append(current)
    return out


# ---------------------------------------------------------------------------
# ABC classification
# ---------------------------------------------------------------------------


@dataclass(frozen=True)
class AbcResult:
    key: str
    value: float
    share: float
    cumulative_share: float
    abc_class: str


def abc_classify(
    items: Sequence[tuple[str, float]], a_threshold: float = 0.80, b_threshold: float = 0.95
) -> list[AbcResult]:
    """Pareto (ABC) classification.

    Items are ranked by value (ties broken by key). An item is class A while the
    cumulative share *before* it is below `a_threshold`, so the item that crosses
    the threshold is still A; likewise for B. Everything else, and every item with
    a value of zero, is C.
    """
    if not 0 < a_threshold < b_threshold <= 1:
        raise ValueError("thresholds must satisfy 0 < a < b <= 1")
    ranked = sorted(items, key=lambda kv: (-kv[1], kv[0]))
    total = sum(max(v, 0.0) for _, v in ranked)
    results: list[AbcResult] = []
    cumulative = 0.0
    for key, value in ranked:
        share = value / total if total > 0 else 0.0
        before = cumulative
        cumulative += share
        if value <= 0:
            cls = "C"
        elif before < a_threshold:
            cls = "A"
        elif before < b_threshold:
            cls = "B"
        else:
            cls = "C"
        results.append(AbcResult(key, value, share, min(cumulative, 1.0), cls))
    return results


# ---------------------------------------------------------------------------
# Streaming per-series statistics (trend and variability)
# ---------------------------------------------------------------------------


@dataclass
class SeriesAccumulator:
    """Accumulates n, Σx, Σy, Σxy, Σx², Σy² so trend and variability can be computed
    without holding the whole series in memory. x = day index, y = units on that day."""

    n: int = 0
    sx: float = 0.0
    sy: float = 0.0
    sxy: float = 0.0
    sxx: float = 0.0
    syy: float = 0.0
    zero_days: int = 0

    def add(self, x: float, y: float) -> None:
        self.n += 1
        self.sx += x
        self.sy += y
        self.sxy += x * y
        self.sxx += x * x
        self.syy += y * y
        if y == 0:
            self.zero_days += 1

    @property
    def mean(self) -> float | None:
        return self.sy / self.n if self.n else None

    @property
    def std(self) -> float | None:
        """Sample standard deviation (n - 1)."""
        if self.n < 2:
            return None
        var = (self.syy - self.sy * self.sy / self.n) / (self.n - 1)
        return math.sqrt(max(var, 0.0))

    @property
    def slope(self) -> float | None:
        """Ordinary least-squares slope of y on x (units per day)."""
        denom = self.n * self.sxx - self.sx * self.sx
        if self.n < 2 or denom == 0:
            return None
        return (self.n * self.sxy - self.sx * self.sy) / denom


MIN_DAYS_FOR_TREND = 28
TREND_THRESHOLD_PCT = 5.0  # % change per 30 days
CV_X_MAX = 0.5
CV_Y_MAX = 1.0


def coefficient_of_variation(acc: SeriesAccumulator) -> float | None:
    mean, std = acc.mean, acc.std
    if mean is None or std is None or mean == 0:
        return None
    return std / mean


def xyz_class(cv: float | None) -> str | None:
    """X = stable demand (CV < 0.5), Y = variable (< 1.0), Z = erratic (>= 1.0)."""
    if cv is None:
        return None
    if cv < CV_X_MAX:
        return "X"
    if cv < CV_Y_MAX:
        return "Y"
    return "Z"


@dataclass(frozen=True)
class Trend:
    slope_per_day: float | None
    pct_per_30_days: float | None
    direction: str  # growing | declining | stable | insufficient_data


def trend(acc: SeriesAccumulator) -> Trend:
    if acc.n < MIN_DAYS_FOR_TREND or acc.slope is None or not acc.mean:
        return Trend(acc.slope, None, "insufficient_data")
    pct = acc.slope * 30 / acc.mean * 100
    if pct > TREND_THRESHOLD_PCT:
        direction = "growing"
    elif pct < -TREND_THRESHOLD_PCT:
        direction = "declining"
    else:
        direction = "stable"
    return Trend(acc.slope, pct, direction)


# ---------------------------------------------------------------------------
# Velocity classes
# ---------------------------------------------------------------------------


@dataclass
class VelocityBands:
    fast_min: float | None = None
    slow_max: float | None = None
    method: str = field(default="terciles of average daily units among SKUs with sales")


def velocity_bands(rates: Sequence[float]) -> VelocityBands:
    """Tercile cut points of average daily units over SKUs that sold anything."""
    positive = sorted(r for r in rates if r > 0)
    if len(positive) < 3:
        return VelocityBands()
    return VelocityBands(fast_min=_quantile(positive, 2 / 3), slow_max=_quantile(positive, 1 / 3))


def velocity_class(rate: float, bands: VelocityBands) -> str:
    if rate <= 0:
        return "no_sales"
    if bands.fast_min is None or bands.slow_max is None:
        return "unclassified"
    if rate >= bands.fast_min:
        return "fast"
    if rate <= bands.slow_max:
        return "slow"
    return "steady"


def _quantile(sorted_values: Sequence[float], q: float) -> float:
    """Linear-interpolation quantile (same as numpy's default)."""
    pos = (len(sorted_values) - 1) * q
    lo = math.floor(pos)
    hi = math.ceil(pos)
    if lo == hi:
        return sorted_values[lo]
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (pos - lo)


def pct_change(current: float, previous: float) -> float | None:
    if previous == 0:
        return None
    return (current - previous) / previous * 100
