"""
Per-series statistical forecasting models.

Every model takes a daily history `y` (float array, NaN = no record that day,
never an invented zero; see ADR-013) and the weekday of `y[0]` (Mon=0), and
returns `horizon` non-negative point forecasts for the days after `y[-1]`.
Formulas are documented in docs/forecasting-methodology.md.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

SEASON = 7  # weekly seasonality on daily data


def _observed(y: np.ndarray) -> np.ndarray:
    return y[~np.isnan(y)]


def _fallback(y: np.ndarray) -> float:
    obs = _observed(y)
    return float(obs.mean()) if obs.size else 0.0


def naive(y: np.ndarray, weekday0: int, horizon: int) -> np.ndarray:
    """Last observed value repeated."""
    obs = _observed(y)
    return np.full(horizon, float(obs[-1]) if obs.size else 0.0)


def seasonal_naive(y: np.ndarray, weekday0: int, horizon: int) -> np.ndarray:
    """Value on the most recent observed day with the same weekday."""
    n = y.size
    out = np.empty(horizon)
    fallback = _fallback(y)
    for h in range(horizon):
        idx = n + h - SEASON * (1 + h // SEASON)  # same weekday, last observed week
        value = np.nan
        while idx >= 0:
            if not np.isnan(y[idx]):
                value = y[idx]
                break
            idx -= SEASON
        out[h] = fallback if np.isnan(value) else value
    return out


def moving_average(y: np.ndarray, weekday0: int, horizon: int, window: int = 28) -> np.ndarray:
    """Mean of the observed days in the last `window` days."""
    recent = _observed(y[-window:])
    level = float(recent.mean()) if recent.size else _fallback(y)
    return np.full(horizon, level)


def seasonal_moving_average(y: np.ndarray, weekday0: int, horizon: int, weeks: int = 8) -> np.ndarray:
    """For each weekday: mean of that weekday's observed values over the last `weeks` weeks."""
    n = y.size
    by_weekday = np.full(SEASON, np.nan)
    for wd in range(SEASON):
        # Index of the most recent day in the history that falls on weekday `wd`.
        last = n - 1 - ((weekday0 + n - 1 - wd) % SEASON)
        idx = np.arange(last, max(last - SEASON * weeks, -1), -SEASON)
        vals = _observed(y[idx]) if idx.size else np.array([])
        if vals.size:
            by_weekday[wd] = vals.mean()
    level = moving_average(y, weekday0, 1)[0]
    by_weekday = np.where(np.isnan(by_weekday), level, by_weekday)
    weekdays = (weekday0 + n + np.arange(horizon)) % SEASON
    return by_weekday[weekdays]


# Holt-Winters grid: (alpha, beta, gamma); damped trend with phi = 0.9.
_HW_ALPHA = np.array([0.05, 0.1, 0.2, 0.4])
_HW_BETA = np.array([0.0, 0.02])
_HW_GAMMA = np.array([0.05, 0.15])
_HW_GRID = np.array(np.meshgrid(_HW_ALPHA, _HW_BETA, _HW_GAMMA, indexing="ij")).reshape(3, -1)
HW_PHI = 0.9
_HW_MIN_DAYS = 4 * SEASON


def holt_winters(y: np.ndarray, weekday0: int, horizon: int) -> np.ndarray:
    """
    Additive Holt-Winters with damped trend and weekly seasonality.

    Smoothing parameters are chosen from a small grid by in-sample one-step-ahead
    squared error (all grid points run at once as vectors). Missing days skip the
    update: the state simply rolls forward on its own forecast.
    """
    n = y.size
    obs_count = int((~np.isnan(y)).sum())
    if obs_count < _HW_MIN_DAYS:
        return seasonal_moving_average(y, weekday0, horizon)

    alpha, beta, gamma = _HW_GRID
    k = alpha.size

    # Initial state from the first two weeks (missing days ignored).
    first = y[: 2 * SEASON]
    level0 = np.nanmean(first) if np.any(~np.isnan(first)) else _fallback(y)
    season0 = np.zeros(SEASON)
    for j in range(SEASON):
        vals = _observed(first[j::SEASON])
        if vals.size:
            season0[(weekday0 + j) % SEASON] = vals.mean() - level0
    season0 -= season0.mean()

    level = np.full(k, level0)
    trend = np.zeros(k)
    season = np.tile(season0, (k, 1))  # indexed by weekday
    sse = np.zeros(k)
    warmup = 2 * SEASON

    for t in range(n):
        wd = (weekday0 + t) % SEASON
        s = season[:, wd]
        pred = level + HW_PHI * trend + s
        value = y[t]
        if np.isnan(value):
            level, trend = level + HW_PHI * trend, HW_PHI * trend
            continue
        if t >= warmup:
            sse += (value - pred) ** 2
        prev_level = level
        level = alpha * (value - s) + (1 - alpha) * (level + HW_PHI * trend)
        trend = beta * (level - prev_level) + (1 - beta) * HW_PHI * trend
        season[:, wd] = gamma * (value - level) + (1 - gamma) * s

    best = int(np.argmin(sse))
    lv, tr, ss = level[best], trend[best], season[best]
    damp = np.cumsum(HW_PHI ** np.arange(1, horizon + 1))
    weekdays = (weekday0 + n + np.arange(horizon)) % SEASON
    return lv + damp * tr + ss[weekdays]


def croston_sba(y: np.ndarray, weekday0: int, horizon: int, alpha: float = 0.1) -> np.ndarray:
    """
    Croston's method with the Syntetos-Boylan bias correction, for intermittent
    demand: smooth the non-zero sizes and the intervals between them separately.
    """
    obs = _observed(y)
    nonzero = np.flatnonzero(obs > 0)
    if nonzero.size == 0:
        return np.zeros(horizon)
    if nonzero.size == 1:
        return np.full(horizon, float(obs[nonzero[0]]) / max(1, obs.size))
    size = float(obs[nonzero[0]])
    interval = float(nonzero[0] + 1)
    for prev, cur in zip(nonzero[:-1], nonzero[1:]):
        size = alpha * obs[cur] + (1 - alpha) * size
        interval = alpha * (cur - prev) + (1 - alpha) * interval
    return np.full(horizon, (1 - alpha / 2) * size / interval)


@dataclass(frozen=True)
class ModelSpec:
    key: str
    name: str
    description: str
    fn: Callable[[np.ndarray, int, int], np.ndarray] | None  # None = global model


STAT_MODELS: dict[str, ModelSpec] = {
    m.key: m
    for m in [
        ModelSpec("naive", "Naive", "Last observed value repeated", naive),
        ModelSpec("seasonal_naive", "Seasonal naive", "Same weekday, last week", seasonal_naive),
        ModelSpec("moving_average", "Moving average (28 days)", "Mean of the last 28 days", moving_average),
        ModelSpec(
            "seasonal_moving_average",
            "Weekday moving average (8 weeks)",
            "Mean of the same weekday over the last 8 weeks",
            seasonal_moving_average,
        ),
        ModelSpec(
            "holt_winters",
            "Holt-Winters (damped, weekly)",
            "Exponential smoothing of level, damped trend and weekday pattern",
            holt_winters,
        ),
        ModelSpec("croston_sba", "Croston (SBA)", "For intermittent demand: smooths sizes and intervals", croston_sba),
    ]
}

GBM_SPEC = ModelSpec(
    "gradient_boosting",
    "Gradient boosting (global)",
    "One model across all series, trained on recent-level, weekday and horizon features",
    None,
)

ALL_MODELS: dict[str, ModelSpec] = {**STAT_MODELS, GBM_SPEC.key: GBM_SPEC}

# Preference order for ties in model selection: simpler first.
MODEL_ORDER = list(ALL_MODELS)


def forecast_stat(key: str, y: np.ndarray, weekday0: int, horizon: int) -> np.ndarray:
    out = STAT_MODELS[key].fn(y, weekday0, horizon)  # type: ignore[misc]
    out = np.asarray(out, dtype=float)
    out[~np.isfinite(out)] = 0.0
    return np.clip(out, 0.0, None)
