"""
Global gradient-boosting forecaster (direct multi-horizon).

One model is trained across all series. Each training row is
(series, origin day o, horizon h) -> units on day o + h, described only by
information available at the origin: recent levels, variability, the share of
zero days, the same-weekday averages for the target weekday, the target weekday
and h. Training targets never pass the cutoff, so backtests have no look-ahead.

Promotions are deliberately not a feature: future promotion plans are not in
the data, and using actual promo flags in backtests would leak information the
forecast would not have.
"""
from __future__ import annotations

import warnings

import numpy as np
try:  # scikit-learn is optional: without it the GBM model is reported as unavailable.
    from sklearn.ensemble import HistGradientBoostingRegressor

    AVAILABLE = True
except ImportError:  # pragma: no cover - exercised only in slim deployments
    AVAILABLE = False

SEASON = 7
MIN_HISTORY = 56  # days of history needed before an origin can be used for training
FEATURES = [
    "horizon",
    "target_weekday",
    "mean_7",
    "mean_28",
    "mean_56",
    "std_28",
    "zero_share_28",
    "observed_share_56",
    "weekday_mean_4w",
    "weekday_mean_8w",
    "ratio_7_28",
    "weekday_factor_8w",
]


def _nanmean(a: np.ndarray) -> np.ndarray:
    count = (~np.isnan(a)).sum(axis=1)
    total = np.nansum(a, axis=1)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(count > 0, total / np.maximum(count, 1), np.nan)


def _origin_stats(Y: np.ndarray, o: int, weekday0: int) -> dict[str, np.ndarray]:
    """Per-series statistics from the days up to and including index `o`."""
    def window(days: int) -> np.ndarray:
        return Y[:, max(0, o - days + 1) : o + 1]

    w28, w56 = window(28), window(56)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        std28 = np.nanstd(w28, axis=1, ddof=1)
    obs28 = (~np.isnan(w28)).sum(axis=1)
    zeros28 = (w28 == 0).sum(axis=1)
    stats = {
        "mean_7": _nanmean(window(7)),
        "mean_28": _nanmean(w28),
        "mean_56": _nanmean(w56),
        "std_28": std28,
        "zero_share_28": np.where(obs28 > 0, zeros28 / np.maximum(obs28, 1), np.nan),
        "observed_share_56": (~np.isnan(w56)).sum(axis=1) / 56.0,
    }
    wd4 = np.full((Y.shape[0], SEASON), np.nan)
    wd8 = np.full((Y.shape[0], SEASON), np.nan)
    for wd in range(SEASON):
        last = o - ((weekday0 + o - wd) % SEASON)
        idx8 = np.arange(last, last - 8 * SEASON, -SEASON)
        idx8 = idx8[idx8 >= 0]
        if idx8.size:
            wd8[:, wd] = _nanmean(Y[:, idx8])
            wd4[:, wd] = _nanmean(Y[:, idx8[:4]])
    stats["wd4"] = wd4
    stats["wd8"] = wd8
    return stats


def _rows_for_origin(
    Y: np.ndarray, o: int, weekday0: int, horizons: np.ndarray
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Feature matrix for every series x horizon at origin o, plus series and target indices."""
    s = _origin_stats(Y, o, weekday0)
    n_series = Y.shape[0]
    series_idx = np.repeat(np.arange(n_series), horizons.size)
    h = np.tile(horizons, n_series)
    target_wd = (weekday0 + o + h) % SEASON
    with np.errstate(invalid="ignore", divide="ignore"):
        ratio_7_28 = s["mean_7"] / s["mean_28"]
        wd_factor = s["wd8"] / s["mean_56"][:, None]
    X = np.column_stack([
        h,
        target_wd,
        s["mean_7"][series_idx],
        s["mean_28"][series_idx],
        s["mean_56"][series_idx],
        s["std_28"][series_idx],
        s["zero_share_28"][series_idx],
        s["observed_share_56"][series_idx],
        s["wd4"][series_idx, target_wd],
        s["wd8"][series_idx, target_wd],
        ratio_7_28[series_idx],
        wd_factor[series_idx, target_wd],
    ]).astype(float)
    X[~np.isfinite(X)] = np.nan
    return X, series_idx, o + h


def training_set(
    Y: np.ndarray, weekday0: int, cutoff: int, horizon: int
) -> tuple[np.ndarray, np.ndarray]:
    """Rows whose origin and target are both on or before `cutoff` (inclusive)."""
    X_parts, y_parts = [], []
    horizons = np.arange(1, horizon + 1)
    # Origins share the forecast origin's weekday, stepping back one week at a time.
    for o in range(cutoff - SEASON, MIN_HISTORY - 2, -SEASON):
        X, sidx, tidx = _rows_for_origin(Y, o, weekday0, horizons)
        valid = tidx <= cutoff
        X, sidx, tidx = X[valid], sidx[valid], tidx[valid]
        target = Y[sidx, tidx]
        keep = ~np.isnan(target) & ~np.isnan(X[:, FEATURES.index("mean_28")])
        X_parts.append(X[keep])
        y_parts.append(target[keep])
    if not X_parts:
        return np.empty((0, len(FEATURES))), np.empty(0)
    return np.vstack(X_parts), np.concatenate(y_parts)


def fit_predict(Y: np.ndarray, weekday0: int, origin: int, horizon: int) -> np.ndarray | None:
    """
    Train on data up to `origin` and forecast days origin+1 .. origin+horizon for
    every series. Returns an array (series x horizon), or None when there is too
    little history to train.
    """
    if not AVAILABLE:
        return None
    X_train, y_train = training_set(Y, weekday0, origin, horizon)
    if y_train.size < 200:
        return None
    model = HistGradientBoostingRegressor(
        loss="poisson",
        learning_rate=0.1,
        max_iter=100,
        max_leaf_nodes=31,
        min_samples_leaf=40,
        l2_regularization=1.0,
        early_stopping=False,
        random_state=0,
    )
    model.fit(X_train, y_train)
    X_pred, _, _ = _rows_for_origin(Y, origin, weekday0, np.arange(1, horizon + 1))
    pred = model.predict(X_pred).reshape(Y.shape[0], horizon)
    pred[~np.isfinite(pred)] = 0.0
    return np.clip(pred, 0.0, None)
