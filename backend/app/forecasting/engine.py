"""
Forecasting engine: rolling-origin backtests, per-series model selection,
empirical prediction intervals and final forecasts.

Input is a dense matrix Y (series x days) of recorded daily units, with NaN on
days without a record. No database access here, so everything is unit-testable.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from app.forecasting import gbm
from app.forecasting.models import GBM_SPEC, MODEL_ORDER, SEASON, STAT_MODELS, forecast_stat

MIN_TRAIN_OBSERVED = 28  # observed days a series needs before an origin to be evaluated
MIN_TRAIN_DAYS = 56  # days of history before the earliest backtest origin
MIN_RESIDUALS_FOR_INTERVAL = 14
INTERVAL_LEVEL = 0.8
_Q_LOW, _Q_HIGH = (1 - INTERVAL_LEVEL) / 2, 1 - (1 - INTERVAL_LEVEL) / 2
FALLBACK_MODEL = "seasonal_moving_average"


class EngineError(ValueError):
    """The request cannot be forecast (reported to the client as HTTP 422)."""


@dataclass
class ModelScore:
    model: str
    n_points: int
    abs_error: float
    sq_error: float
    error: float  # sum of (forecast - actual)
    actual: float
    mase_scale: float | None

    @property
    def mae(self) -> float | None:
        return self.abs_error / self.n_points if self.n_points else None

    @property
    def rmse(self) -> float | None:
        return (self.sq_error / self.n_points) ** 0.5 if self.n_points else None

    @property
    def wape(self) -> float | None:
        return self.abs_error / self.actual if self.actual > 0 else None

    @property
    def bias(self) -> float | None:
        return self.error / self.actual if self.actual > 0 else None

    @property
    def mase(self) -> float | None:
        if not self.n_points or not self.mase_scale:
            return None
        return self.mae / self.mase_scale


@dataclass
class SeriesResult:
    index: int
    observed_days: int
    selected_model: str
    selection_reason: str  # "backtest" | "insufficient_history"
    forecast: np.ndarray
    lower: np.ndarray | None
    upper: np.ndarray | None
    scores: dict[str, ModelScore] = field(default_factory=dict)
    intermittent: bool = False


@dataclass
class EngineResult:
    horizon: int
    folds: int
    fold_origins: list[int]
    models: list[str]
    series: list[SeriesResult]
    interval_hits: int
    interval_points: int
    gbm_trained: bool

    @property
    def interval_coverage(self) -> float | None:
        return self.interval_hits / self.interval_points if self.interval_points else None


def seasonal_naive_scale(y: np.ndarray) -> float | None:
    """Mean absolute difference between each day and the same weekday a week earlier."""
    if y.size <= SEASON:
        return None
    diff = np.abs(y[SEASON:] - y[:-SEASON])
    diff = diff[~np.isnan(diff)]
    if diff.size == 0:
        return None
    scale = float(diff.mean())
    return scale if scale > 0 else None


def plan_folds(n_days: int, horizon: int, folds: int) -> list[int]:
    """Backtest origins (index of the last training day), most recent first."""
    origins = []
    for k in range(1, folds + 1):
        origin = n_days - 1 - k * horizon
        if origin + 1 < MIN_TRAIN_DAYS:
            break
        origins.append(origin)
    return origins


def run_engine(
    Y: np.ndarray,
    weekday0: int,
    horizon: int,
    folds: int,
    models: list[str],
) -> EngineResult:
    if Y.ndim != 2 or Y.shape[0] == 0:
        raise EngineError("No sales series to forecast for these filters")
    n_series, n_days = Y.shape
    if n_days < MIN_TRAIN_DAYS:
        raise EngineError(
            f"At least {MIN_TRAIN_DAYS} days of sales history are needed; the data covers {n_days}"
        )
    models = [m for m in MODEL_ORDER if m in models]
    if not models:
        raise EngineError("Choose at least one model")

    origins = plan_folds(n_days, horizon, folds)
    observed = ~np.isnan(Y)
    starts = np.where(observed.any(axis=1), observed.argmax(axis=1), n_days)

    # preds[model][fold] -> (series x horizon), NaN where the series was not evaluated
    preds: dict[str, list[np.ndarray]] = {m: [] for m in models}
    actuals: list[np.ndarray] = []
    eligible_by_fold: list[np.ndarray] = []
    gbm_trained = False

    for origin in origins:
        eligible = observed[:, : origin + 1].sum(axis=1) >= MIN_TRAIN_OBSERVED
        eligible_by_fold.append(eligible)
        actuals.append(Y[:, origin + 1 : origin + 1 + horizon])
        for m in models:
            out = np.full((n_series, horizon), np.nan)
            if m == GBM_SPEC.key:
                # Only data up to the origin is passed in: no look-ahead by construction.
                pred = gbm.fit_predict(Y[:, : origin + 1], weekday0, origin, horizon)
                if pred is not None:
                    out[eligible] = pred[eligible]
            else:
                for s in np.flatnonzero(eligible):
                    hist = Y[s, starts[s] : origin + 1]
                    out[s] = forecast_stat(m, hist, (weekday0 + starts[s]) % SEASON, horizon)
            preds[m].append(out)

    # Final forecasts from the last day with data.
    final_origin = n_days - 1
    final: dict[str, np.ndarray] = {}
    gbm_final = None
    if GBM_SPEC.key in models:
        gbm_final = gbm.fit_predict(Y, weekday0, final_origin, horizon)
        gbm_trained = gbm_final is not None

    results: list[SeriesResult] = []
    hits = points = 0
    scale_cut = origins[0] + 1 if origins else n_days
    for s in range(n_series):
        hist_all = Y[s, starts[s] :]
        scale = seasonal_naive_scale(Y[s, starts[s] : scale_cut])
        scores: dict[str, ModelScore] = {}
        for m in models:
            abs_e = sq_e = err = act = 0.0
            n = 0
            for k in range(len(origins)):
                p, a = preds[m][k][s], actuals[k][s]
                ok = ~np.isnan(p) & ~np.isnan(a)
                if not ok.any():
                    continue
                e = p[ok] - a[ok]
                abs_e += float(np.abs(e).sum())
                sq_e += float((e**2).sum())
                err += float(e.sum())
                act += float(a[ok].sum())
                n += int(ok.sum())
            if n:
                scores[m] = ModelScore(m, n, abs_e, sq_e, err, act, scale)

        if scores:
            selected = min(scores.values(), key=lambda sc: (sc.mae, MODEL_ORDER.index(sc.model))).model
            reason = "backtest"
        else:
            # Too little history to backtest: always the robust weekday moving average,
            # whatever models were requested (reported through selection_reason).
            selected, reason = FALLBACK_MODEL, "insufficient_history"

        if selected == GBM_SPEC.key and gbm_final is not None:
            point = gbm_final[s]
        else:
            if selected == GBM_SPEC.key:  # GBM could not be trained on the full history
                selected, reason = FALLBACK_MODEL, "gbm_unavailable"
            point = forecast_stat(selected, hist_all, (weekday0 + starts[s]) % SEASON, horizon)

        # Empirical interval from the selected model's backtest residuals (actual - forecast).
        fold_resid = []
        if reason == "backtest":
            for k in range(len(origins)):
                p, a = preds[selected][k][s], actuals[k][s]
                ok = ~np.isnan(p) & ~np.isnan(a)
                fold_resid.append((a[ok] - p[ok], p[ok], a[ok]))
        resid = np.concatenate([r for r, _, _ in fold_resid]) if fold_resid else np.array([])
        lower = upper = None
        if resid.size >= MIN_RESIDUALS_FOR_INTERVAL:
            q_lo, q_hi = np.quantile(resid, [_Q_LOW, _Q_HIGH])
            lower = np.clip(point + q_lo, 0.0, None)
            upper = np.clip(point + q_hi, 0.0, None)
            # Out-of-fold coverage: each fold judged with quantiles from the other folds only.
            if len(fold_resid) >= 2:
                for k, (_, p, a) in enumerate(fold_resid):
                    others = np.concatenate([r for j, (r, _, _) in enumerate(fold_resid) if j != k])
                    if others.size < MIN_RESIDUALS_FOR_INTERVAL or a.size == 0:
                        continue
                    lo, hi = np.quantile(others, [_Q_LOW, _Q_HIGH])
                    inside = (a >= np.clip(p + lo, 0, None)) & (a <= np.clip(p + hi, 0, None))
                    hits += int(inside.sum())
                    points += int(a.size)

        obs = hist_all[~np.isnan(hist_all)]
        results.append(
            SeriesResult(
                index=s,
                observed_days=int(obs.size),
                selected_model=selected,
                selection_reason=reason,
                forecast=point,
                lower=lower,
                upper=upper,
                scores=scores,
                intermittent=bool(obs.size and (obs == 0).mean() >= 0.3),
            )
        )

    return EngineResult(
        horizon=horizon,
        folds=len(origins),
        fold_origins=origins,
        models=models,
        series=results,
        interval_hits=hits,
        interval_points=points,
        gbm_trained=gbm_trained,
    )
