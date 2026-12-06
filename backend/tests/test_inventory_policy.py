"""Hand-calculated tests for the replenishment policy maths."""
import math

import numpy as np
import pytest

from app.inventory.policy import PolicyInput, compute_policy, days_of_cover, demand_over, safety_stock, z_value

Z95 = 1.6448536269514722


def make(on_hand, on_order=0, **kw):
    base = dict(
        forecast=np.full(28, 10.0),
        error_std=3.0,
        lead_time_days=5,
        lead_time_std_days=1.0,
        review_period_days=7,
        service_level=0.95,
        on_hand=on_hand,
        on_order=on_order,
        excess_days=30,
        unit_cost=2.5,
    )
    base.update(kw)
    return compute_policy(PolicyInput(**base))


def test_z_values():
    assert z_value(0.95) == pytest.approx(Z95)
    assert z_value(0.5) == pytest.approx(0)
    with pytest.raises(ValueError):
        z_value(1.0)


def test_demand_over_fractional_days_and_tail_extension():
    f = np.arange(1.0, 9.0)  # 1..8
    assert demand_over(f, 2.5) == (pytest.approx(1 + 2 + 0.5 * 3), False)
    # 10 days: all 8 days (36) + 2 days of the last-7-day mean (2..8 -> 5)
    assert demand_over(f, 10) == (pytest.approx(46), True)
    assert demand_over(f, 0) == (0.0, False)


def test_safety_stock_formula():
    # z * sqrt(5 * 3^2 + 10^2 * 1^2) = z * sqrt(145)
    assert safety_stock(Z95, 5, 3, 10, 1) == pytest.approx(Z95 * math.sqrt(145))
    assert safety_stock(Z95, 0, 3, 10, 1) == 0


def test_days_of_cover():
    assert days_of_cover(np.array([5.0, 10, 20]), 12) == 1.7  # 5 on day 0, then 7 of day 1's 10
    assert days_of_cover(np.full(28, 10.0), 40) == 4.0
    assert days_of_cover(np.zeros(28), 5) is None
    assert days_of_cover(np.full(28, 10.0), 0) == 0


def test_reorder_point_and_order_up_to_hand_calculation():
    r = make(on_hand=40, on_order=20)
    # L = 5, R = 7, P = 12, d = 10, sigma = 3, sigma_L = 1
    assert r.demand_lead_time == 50 and r.demand_protection == 120
    assert r.reorder_point == pytest.approx(50 + Z95 * math.sqrt(145))  # 69.81
    assert r.order_up_to == pytest.approx(120 + Z95 * math.sqrt(12 * 9 + 100))  # 143.72
    assert r.inventory_position == 60
    assert r.status == "below_reorder_point"
    assert r.recommended_order_qty == math.ceil(r.order_up_to - 60) == 84
    assert r.recommended_order_value == 210.0
    assert r.days_of_cover == 4.0


@pytest.mark.parametrize(
    "on_hand, on_order, status, qty",
    [
        (100, 0, "order_due", 44),  # above s = 69.8, below S = 143.7
        (150, 0, "healthy", 0),  # above S, excess 6.3 < 30 days x 10
        (500, 0, "overstock", 0),  # excess 356 > 300
        (0, 200, "stockout", 0),  # nothing on the shelf, even with stock on order
        (0, 0, "stockout", 144),
    ],
)
def test_statuses(on_hand, on_order, status, qty):
    r = make(on_hand=on_hand, on_order=on_order)
    assert (r.status, r.recommended_order_qty) == (status, qty)


def test_overstock_excess_value():
    r = make(on_hand=500)
    assert r.excess_units == pytest.approx(500 - r.order_up_to)
    assert r.excess_value == pytest.approx(round(r.excess_units * 2.5, 2))


def test_no_snapshot_and_no_demand():
    assert make(on_hand=None).status == "no_snapshot"
    r = make(on_hand=12, forecast=np.zeros(28))
    assert (r.status, r.recommended_order_qty, r.excess_units) == ("no_demand", 0, 12)


def test_missing_error_std_uses_poisson_and_is_flagged():
    r = make(on_hand=100, error_std=None)
    assert r.error_std == pytest.approx(math.sqrt(10)) and "error_std_assumed" in r.flags


def test_long_lead_time_is_flagged_beyond_horizon():
    r = make(on_hand=100, lead_time_days=30)
    assert "beyond_forecast_horizon" in r.flags
    assert r.demand_lead_time == pytest.approx(300)


def test_higher_service_level_means_more_safety_stock():
    low, high = make(on_hand=100, service_level=0.90), make(on_hand=100, service_level=0.98)
    assert high.safety_stock > low.safety_stock and high.order_up_to > low.order_up_to


def test_zero_forecast_with_recent_sales_uses_the_sales_rate():
    # A model that forecasts zero for a product that sold 0.5/day recently must not hide the demand
    r = make(on_hand=0, forecast=np.zeros(28), history_mean_daily=0.5)
    assert "zero_forecast_replaced_by_recent_sales" in r.flags
    assert r.status == "stockout" and r.avg_daily_forecast == pytest.approx(0.5)
    assert r.demand_lead_time == pytest.approx(2.5) and r.recommended_order_qty > 0
    # No recent sales either: genuinely no demand
    r = make(on_hand=3, forecast=np.zeros(28), history_mean_daily=0.0)
    assert r.status == "no_demand" and "zero_forecast_replaced_by_recent_sales" not in r.flags
