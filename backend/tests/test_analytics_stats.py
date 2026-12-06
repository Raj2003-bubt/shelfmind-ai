"""Unit tests for the pure statistics used by sales analytics."""
import pytest

from app.analytics import stats


def test_trailing_sma_skips_missing_and_needs_half_window():
    assert stats.trailing_sma([1, None, 3], 2) == [1, 1, 3]
    # window 4 needs >= 2 observed points
    assert stats.trailing_sma([4, None, None, 8, 2], 4) == [None, None, None, 6, 5]


def test_ema_alpha_and_carry_forward():
    # window 3 -> alpha 0.5
    assert stats.ema([2, 4, None, 8], 3) == [2, 3, 3, 5.5]
    assert stats.ema([None, None], 3) == [None, None]


@pytest.mark.parametrize("fn", [stats.trailing_sma, stats.ema])
def test_moving_average_rejects_bad_window(fn):
    with pytest.raises(ValueError):
        fn([1], 0)


def test_abc_classification_standard_case():
    res = {r.key: r.abc_class for r in stats.abc_classify([("a", 80), ("b", 15), ("c", 5)])}
    assert res == {"a": "A", "b": "B", "c": "C"}


def test_abc_item_crossing_threshold_stays_in_class():
    res = stats.abc_classify([("a", 50), ("b", 40), ("c", 10)])
    assert [(r.key, r.abc_class) for r in res] == [("a", "A"), ("b", "A"), ("c", "B")]
    assert res[-1].cumulative_share == pytest.approx(1.0)


def test_abc_zero_values_are_c_and_ties_sorted_by_key():
    res = stats.abc_classify([("z", 10), ("y", 10), ("x", 0)])
    assert [(r.key, r.abc_class) for r in res] == [("y", "A"), ("z", "A"), ("x", "C")]
    assert all(r.abc_class == "C" for r in stats.abc_classify([("a", 0), ("b", 0)]))


def test_abc_rejects_bad_thresholds():
    with pytest.raises(ValueError):
        stats.abc_classify([("a", 1)], a_threshold=0.9, b_threshold=0.8)


def _acc(values):
    acc = stats.SeriesAccumulator()
    for i, v in enumerate(values):
        acc.add(i, v)
    return acc


def test_trend_growing_stable_and_insufficient():
    growing = stats.trend(_acc(list(range(30))))
    assert growing.slope_per_day == pytest.approx(1.0)
    assert growing.pct_per_30_days == pytest.approx(30 / 14.5 * 100)
    assert growing.direction == "growing"
    assert stats.trend(_acc([5] * 30)).direction == "stable"
    assert stats.trend(_acc(list(range(30, 0, -1)))).direction == "declining"
    assert stats.trend(_acc([1, 2, 3])).direction == "insufficient_data"


def test_cv_and_xyz():
    assert stats.coefficient_of_variation(_acc([10, 10, 10])) == 0
    assert stats.xyz_class(0.0) == "X"
    assert stats.xyz_class(0.7) == "Y"
    assert stats.xyz_class(1.2) == "Z"
    assert stats.xyz_class(None) is None
    # sample std of [0, 10] = 7.071; mean 5 -> CV 1.414
    assert stats.coefficient_of_variation(_acc([0, 10])) == pytest.approx(1.41421, rel=1e-4)
    assert stats.coefficient_of_variation(_acc([0, 0])) is None  # mean zero


def test_velocity_bands_and_classes():
    bands = stats.velocity_bands([1, 2, 3, 0])
    assert bands.fast_min == pytest.approx(2.3333, rel=1e-3)
    assert bands.slow_max == pytest.approx(1.6667, rel=1e-3)
    assert [stats.velocity_class(r, bands) for r in (3, 2, 1, 0)] == ["fast", "steady", "slow", "no_sales"]
    assert stats.velocity_class(5, stats.velocity_bands([5, 1])) == "unclassified"


def test_pct_change():
    assert stats.pct_change(110, 100) == pytest.approx(10)
    assert stats.pct_change(5, 0) is None
