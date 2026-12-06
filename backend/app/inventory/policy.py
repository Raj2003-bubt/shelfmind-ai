"""
Replenishment policy maths for one store x SKU (pure functions, no database).

Policy: periodic review every R days, order up to S; the reorder point s flags
items that cannot wait for the next review. With L = supplier lead time
(days), sigma_L its standard deviation, sigma = daily forecast-error standard
deviation and d = average forecast demand per day:

    safety stock over T days  SS(T) = z * sqrt(T * sigma^2 + d^2 * sigma_L^2)
    reorder point             s     = D(L)     + SS(L)
    order-up-to level         S     = D(R + L) + SS(R + L)
    order now                 Q     = ceil(S - IP)  when IP < S, IP = on hand + on order

D(T) is the forecast demand over the next T days. Formulas and assumptions are
documented in docs/inventory-methodology.md.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from statistics import NormalDist

import numpy as np

TAIL_DAYS = 7  # forecast beyond the horizon = mean of the last 7 forecast days
NO_DEMAND_PER_DAY = 0.01
MAX_COVER_DAYS = 365
STALE_SNAPSHOT_DAYS = 7

STATUS_ORDER = [
    "stockout",
    "below_reorder_point",
    "order_due",
    "healthy",
    "overstock",
    "no_demand",
    "no_snapshot",
]


def z_value(service_level: float) -> float:
    if not 0.5 <= service_level < 1:
        raise ValueError("service level must be in [0.5, 1)")
    return NormalDist().inv_cdf(service_level)


def demand_over(forecast: np.ndarray, days: float) -> tuple[float, bool]:
    """Forecast demand over the next `days` days (fractional days allowed).
    Returns (demand, extended): `extended` is True when the period runs past
    the forecast horizon and the tail mean was used for the extra days."""
    if days <= 0:
        return 0.0, False
    n = forecast.size
    tail = float(forecast[-TAIL_DAYS:].mean()) if n else 0.0
    whole = int(math.floor(days))
    frac = days - whole
    total = float(forecast[: min(whole, n)].sum())
    extended = whole > n or (frac > 0 and whole >= n)
    if whole > n:
        total += (whole - n) * tail
    if frac > 0:
        total += frac * (float(forecast[whole]) if whole < n else tail)
    return total, extended


def safety_stock(z: float, days: float, error_std: float, mean_daily: float, lead_time_std: float) -> float:
    if days <= 0:
        return 0.0
    return z * math.sqrt(days * error_std**2 + (mean_daily**2) * (lead_time_std**2))


def days_of_cover(forecast: np.ndarray, stock: float) -> float | None:
    """Days until cumulative forecast demand exceeds `stock` (None when beyond a year)."""
    if stock <= 0:
        return 0.0
    tail = float(forecast[-TAIL_DAYS:].mean()) if forecast.size else 0.0
    cum = 0.0
    for day in range(MAX_COVER_DAYS):
        demand = float(forecast[day]) if day < forecast.size else tail
        if demand <= 0:
            continue
        if cum + demand >= stock:
            return round(day + (stock - cum) / demand, 1)
        cum += demand
    return None


@dataclass
class PolicyInput:
    forecast: np.ndarray  # daily forecast from the first day after the history
    error_std: float | None  # daily forecast-error standard deviation (backtest RMSE)
    lead_time_days: float
    lead_time_std_days: float
    review_period_days: int
    service_level: float
    on_hand: float | None  # None = no inventory snapshot
    on_order: float
    excess_days: int
    unit_cost: float | None = None
    # Average units per recorded day over the last 28 days of history. Used
    # instead of a forecast that predicts no demand while recent sales exist
    # (an MAE-selected model can forecast zero for sparse sellers).
    history_mean_daily: float | None = None


@dataclass
class PolicyResult:
    service_level: float
    z: float
    avg_daily_forecast: float
    error_std: float
    demand_lead_time: float
    demand_protection: float
    safety_stock: float  # SS(R + L), the buffer inside the order-up-to level
    safety_stock_lead_time: float  # SS(L), the buffer inside the reorder point
    reorder_point: float
    order_up_to: float
    inventory_position: float | None
    days_of_cover: float | None
    recommended_order_qty: int
    recommended_order_value: float | None
    excess_units: float
    excess_value: float | None
    status: str
    flags: list[str] = field(default_factory=list)


def compute_policy(inp: PolicyInput) -> PolicyResult:
    flags: list[str] = []
    z = z_value(inp.service_level)
    L = max(0.0, inp.lead_time_days)
    P = L + inp.review_period_days

    forecast = inp.forecast
    if (
        inp.history_mean_daily is not None
        and inp.history_mean_daily >= NO_DEMAND_PER_DAY
        and demand_over(forecast, max(P, 1.0))[0] / max(P, 1.0) < NO_DEMAND_PER_DAY
    ):
        forecast = np.full(max(forecast.size, 1), float(inp.history_mean_daily))
        flags.append("zero_forecast_replaced_by_recent_sales")

    d_lead, ext_l = demand_over(forecast, L)
    d_prot, ext_p = demand_over(forecast, P)
    if ext_l or ext_p:
        flags.append("beyond_forecast_horizon")
    mean_daily = d_prot / P if P > 0 else 0.0

    if inp.error_std is None:
        error_std = math.sqrt(max(mean_daily, 0.0))  # Poisson assumption
        flags.append("error_std_assumed")
    else:
        error_std = inp.error_std

    ss_lead = safety_stock(z, L, error_std, mean_daily, inp.lead_time_std_days)
    ss_prot = safety_stock(z, P, error_std, mean_daily, inp.lead_time_std_days)
    reorder_point = d_lead + ss_lead
    order_up_to = d_prot + ss_prot

    def money(units: float) -> float | None:
        return round(units * inp.unit_cost, 2) if inp.unit_cost is not None else None

    if inp.on_hand is None:
        return PolicyResult(
            service_level=inp.service_level, z=z, avg_daily_forecast=mean_daily, error_std=error_std,
            demand_lead_time=d_lead, demand_protection=d_prot, safety_stock=ss_prot, safety_stock_lead_time=ss_lead,
            reorder_point=reorder_point, order_up_to=order_up_to, inventory_position=None,
            days_of_cover=None, recommended_order_qty=0, recommended_order_value=None,
            excess_units=0.0, excess_value=None, status="no_snapshot", flags=flags,
        )

    position = inp.on_hand + inp.on_order
    order_qty = max(0, math.ceil(order_up_to - position - 1e-9))
    excess = max(0.0, position - order_up_to)
    cover = days_of_cover(forecast, inp.on_hand)

    if mean_daily < NO_DEMAND_PER_DAY:
        status = "no_demand"
        order_qty = 0
        excess = position  # nothing is expected to sell: all stock is idle
    elif inp.on_hand <= 0:
        status = "stockout"
    elif position < reorder_point:
        status = "below_reorder_point"
    elif excess > inp.excess_days * mean_daily:
        status = "overstock"
    elif order_qty > 0:
        status = "order_due"
    else:
        status = "healthy"

    return PolicyResult(
        service_level=inp.service_level,
        z=z,
        avg_daily_forecast=mean_daily,
        error_std=error_std,
        demand_lead_time=d_lead,
        demand_protection=d_prot,
        safety_stock=ss_prot,
        safety_stock_lead_time=ss_lead,
        reorder_point=reorder_point,
        order_up_to=order_up_to,
        inventory_position=position,
        days_of_cover=cover,
        recommended_order_qty=order_qty,
        recommended_order_value=money(order_qty),
        excess_units=excess,
        excess_value=money(excess),
        status=status,
        flags=flags,
    )
