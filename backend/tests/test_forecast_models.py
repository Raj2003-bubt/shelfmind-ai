"""Unit tests for the statistical forecasting models and the backtesting engine."""
import numpy as np
import pytest

from app.forecasting import engine, gbm
from app.forecasting.models import (
    croston_sba,
    forecast_stat,
    holt_winters,
    moving_average,
    naive,
    seasonal_moving_average,
    seasonal_naive,
)

NAN = np.nan
PATTERN = np.array([10.0, 12, 14, 16, 18, 30, 20])  # Mon..Sun


def weekly(weeks: int, weekday0: int = 0) -> np.ndarray:
    """A noiseless weekly pattern starting on `weekday0`."""
    days = np.arange(weeks * 7)
    return PATTERN[(weekday0 + days) % 7]


def test_naive_uses_last_observed_value():
    assert naive(np.array([1.0, NAN, 3.0, NAN]), 0, 3).tolist() == [3, 3, 3]


def test_seasonal_naive_repeats_last_week_and_skips_missing_days():
    y = weekly(2)  # starts Monday, ends Sunday
    assert seasonal_naive(y, 0, 9).tolist() == PATTERN.tolist() + PATTERN[:2].tolist()
    y[-7] = NAN  # last Monday missing -> use the Monday before
    assert seasonal_naive(y, 0, 1)[0] == 10


def test_moving_average_ignores_missing_days():
    y = np.array([100.0] + [4.0, NAN, 6.0] * 3)
    assert moving_average(y, 0, 2, window=9).tolist() == [5, 5]


def test_seasonal_moving_average_aligns_weekdays():
    # Series starts on a Wednesday; forecasts must still follow Mon..Sun.
    y = weekly(4, weekday0=2)
    out = seasonal_moving_average(y, 2, 7)
    next_weekday = (2 + y.size) % 7
    expected = PATTERN[(next_weekday + np.arange(7)) % 7]
    assert out == pytest.approx(expected)


def test_holt_winters_recovers_a_clean_weekly_pattern():
    y = weekly(10, weekday0=3)
    out = holt_winters(y, 3, 14)
    expected = PATTERN[((3 + y.size) + np.arange(14)) % 7]
    assert out == pytest.approx(expected, abs=0.5)
    flat = holt_winters(np.full(56, 7.0), 0, 5)
    assert flat == pytest.approx([7] * 5, abs=1e-6)


def test_holt_winters_falls_back_with_short_history():
    y = weekly(2)
    assert holt_winters(y, 0, 7) == pytest.approx(seasonal_moving_average(y, 0, 7))


def test_croston_sba_hand_calculation():
    # Non-zero demand at positions 2 (size 4) and 6 (size 2).
    # size = 0.1*2 + 0.9*4 = 3.8; interval = 0.1*4 + 0.9*3 = 3.1; forecast = 0.95 * 3.8 / 3.1
    out = croston_sba(np.array([0, 0, 4, 0, 0, 0, 2.0]), 0, 2)
    assert out == pytest.approx([0.95 * 3.8 / 3.1] * 2)
    assert croston_sba(np.zeros(10), 0, 3).tolist() == [0, 0, 0]


def test_forecast_stat_never_returns_negative_values():
    y = np.array([50.0, 40, 30, 20, 10, 0, 0] * 6)
    assert (forecast_stat("holt_winters", y, 0, 30) >= 0).all()


# ---------------------------------------------------------------------------
# Engine
# ---------------------------------------------------------------------------


def test_plan_folds_respects_minimum_training_history():
    assert engine.plan_folds(100, 14, 3) == [85, 71, 57]
    assert engine.plan_folds(100, 28, 3) == [71]  # a second fold would leave 44 training days
    assert engine.plan_folds(60, 28, 3) == []


def test_seasonal_naive_scale():
    assert engine.seasonal_naive_scale(np.array([1.0] * 7 + [3.0] * 7)) == 2
    assert engine.seasonal_naive_scale(np.ones(14)) is None  # zero scale -> undefined


def test_engine_metrics_hand_calculation():
    # 70 days of 10 units, except the last week sells 12. Horizon 7, two folds:
    # fold 1 (origin day 62) forecasts 10 for days 63-69 -> 7 errors of -2;
    # fold 2 (origin day 55) forecasts 10 for days 56-62 -> no error.
    y = np.full((1, 70), 10.0)
    y[0, 63:] = 12
    res = engine.run_engine(y, 0, 7, 2, ["naive"])
    assert res.fold_origins == [62, 55]
    sc = res.series[0].scores["naive"]
    assert (sc.n_points, sc.abs_error, sc.actual) == (14, 14, 154)
    assert sc.mae == 1 and sc.wape == pytest.approx(14 / 154) and sc.bias == pytest.approx(-14 / 154)
    assert res.series[0].forecast.tolist() == [12] * 7  # final forecast from the last day


def test_engine_selects_seasonal_model_for_seasonal_series_and_builds_intervals():
    rng = np.random.default_rng(0)
    y = (weekly(20) + rng.normal(0, 0.5, 140))[None, :]
    res = engine.run_engine(y, 0, 14, 3, ["naive", "moving_average", "seasonal_naive", "seasonal_moving_average"])
    s = res.series[0]
    assert s.selected_model in ("seasonal_naive", "seasonal_moving_average")
    assert s.lower is not None and (s.lower <= s.forecast).all() and (s.forecast <= s.upper).all()
    assert res.interval_points > 0


def test_engine_short_series_fall_back_without_interval():
    y = np.full((2, 120), NAN)
    y[0] = weekly(18)[:120]
    y[1, -10:] = 3.0  # only 10 days of history
    res = engine.run_engine(y, 0, 7, 2, ["seasonal_naive", "holt_winters"])
    short = res.series[1]
    assert short.selection_reason == "insufficient_history"
    assert short.selected_model == "seasonal_moving_average"
    assert short.lower is None and short.forecast.tolist() == [3.0] * 7


def test_engine_rejects_too_little_history():
    with pytest.raises(engine.EngineError):
        engine.run_engine(np.ones((1, 30)), 0, 7, 1, ["naive"])


def test_gbm_training_rows_never_look_past_the_cutoff():
    rng = np.random.default_rng(1)
    Y = rng.poisson(5, size=(10, 200)).astype(float)
    Y[:, 150:] = 10_000  # anything after the cutoff would be obvious
    X, y = gbm.training_set(Y, 0, cutoff=149, horizon=14)
    assert y.size > 0 and y.max() < 100
    assert X.shape[1] == len(gbm.FEATURES)


def test_gbm_learns_weekly_pattern():
    rng = np.random.default_rng(2)
    base = weekly(30)
    Y = np.vstack([rng.poisson(base * f) for f in (0.5, 1.0, 1.5, 2.0)] * 5).astype(float)
    pred = gbm.fit_predict(Y, 0, Y.shape[1] - 1, 7)
    assert pred is not None and pred.shape == (20, 7)
    # Saturday is the peak day of PATTERN; the series end on a Sunday so day 6 of the forecast is Saturday.
    assert int(np.argmax(pred[3])) == 5
