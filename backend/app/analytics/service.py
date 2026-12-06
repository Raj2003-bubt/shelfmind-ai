"""
Sales analytics computed from sales_records.

Aggregation happens in SQL (portable across PostgreSQL and SQLite); calendar
bucketing and statistics happen in Python on the much smaller aggregated rows.
Every report carries a DataScope saying which records it was computed from.
"""
from __future__ import annotations

import calendar
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

from sqlalchemy import case, distinct, func, select
from sqlalchemy.orm import Session

from app.analytics import stats
from app.analytics.filters import SalesFilter, data_scope
from app.analytics.schemas import (
    AbcClassSummary,
    GroupPerformance,
    GroupPerformanceReport,
    PeriodTotals,
    ProductPerformance,
    ProductPerformanceReport,
    PromoEffect,
    SalesSummary,
    SalesTimeseries,
    SeasonalIndex,
    SeasonalityReport,
    TimeseriesPoint,
)
from app.models import Category, Product, SalesRecord, Store

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _f(value) -> float:
    return float(value or 0)


def _r(value: float | None, digits: int = 2) -> float | None:
    return None if value is None else round(value, digits)


# ---------------------------------------------------------------------------
# Daily totals (shared by summary, timeseries and seasonality)
# ---------------------------------------------------------------------------


@dataclass
class DayTotal:
    units: int
    revenue: float
    promo_units: int
    records: int


def daily_totals(db: Session, f: SalesFilter) -> dict[date, DayTotal]:
    stmt = (
        select(
            SalesRecord.sales_date,
            func.sum(SalesRecord.units_sold),
            func.sum(SalesRecord.revenue),
            func.sum(case((SalesRecord.on_promotion.is_(True), SalesRecord.units_sold), else_=0)),
            func.count(SalesRecord.id),
        )
        .where(*f.conditions())
        .group_by(SalesRecord.sales_date)
    )
    return {
        d: DayTotal(int(u or 0), _f(r), int(p or 0), int(n))
        for d, u, r, p, n in db.execute(stmt)
    }


# ---------------------------------------------------------------------------
# Summary
# ---------------------------------------------------------------------------


def _period_totals(db: Session, f: SalesFilter) -> PeriodTotals:
    units, revenue, promo, records, skus, stores, days = db.execute(
        select(
            func.sum(SalesRecord.units_sold),
            func.sum(SalesRecord.revenue),
            func.sum(case((SalesRecord.on_promotion.is_(True), SalesRecord.units_sold), else_=0)),
            func.count(SalesRecord.id),
            func.count(distinct(case((SalesRecord.units_sold > 0, SalesRecord.product_id)))),
            func.count(distinct(SalesRecord.store_id)),
            func.count(distinct(SalesRecord.sales_date)),
        ).where(*f.conditions())
    ).one()
    units = int(units or 0)
    return PeriodTotals(
        start=f.start,
        end=f.end,
        units=units,
        revenue=round(_f(revenue), 2),
        records=int(records or 0),
        active_skus=int(skus or 0),
        active_stores=int(stores or 0),
        days_with_data=int(days or 0),
        avg_daily_units=round(units / f.days, 2),
        promo_unit_share=_r(int(promo or 0) / units, 4) if units else None,
    )


def sales_summary(db: Session, f: SalesFilter) -> SalesSummary:
    current = _period_totals(db, f)
    previous = _period_totals(db, f.shifted(f.days))
    return SalesSummary(
        scope=data_scope(db, f),
        current=current,
        previous=previous,
        units_change_pct=_r(stats.pct_change(current.units, previous.units)) if previous.records else None,
        revenue_change_pct=_r(stats.pct_change(current.revenue, previous.revenue)) if previous.records else None,
    )


# ---------------------------------------------------------------------------
# Time series
# ---------------------------------------------------------------------------


def _bucket_start(d: date, granularity: str) -> date:
    if granularity == "week":
        return d - timedelta(days=d.weekday())  # ISO week, Monday start
    if granularity == "month":
        return d.replace(day=1)
    return d


def _bucket_end(start: date, granularity: str) -> date:
    if granularity == "week":
        return start + timedelta(days=6)
    if granularity == "month":
        return start.replace(day=calendar.monthrange(start.year, start.month)[1])
    return start


def sales_timeseries(
    db: Session, f: SalesFilter, granularity: Literal["day", "week", "month"], ma_window: int
) -> SalesTimeseries:
    totals = daily_totals(db, f)
    days = [f.start + timedelta(days=i) for i in range(f.days)]
    daily_units = [totals[d].units if d in totals else None for d in days]

    sma = stats.trailing_sma(daily_units, ma_window)
    ema = stats.ema(daily_units, ma_window)

    if granularity == "day":
        points = [
            TimeseriesPoint(
                period_start=d,
                period_end=d,
                days_in_period=1,
                days_with_data=1 if d in totals else 0,
                is_partial=False,
                units=totals[d].units if d in totals else None,
                revenue=round(totals[d].revenue, 2) if d in totals else None,
                promo_units=totals[d].promo_units if d in totals else None,
                avg_daily_units=float(totals[d].units) if d in totals else None,
                sma=_r(sma[i]),
                ema=_r(ema[i]),
            )
            for i, d in enumerate(days)
        ]
        return SalesTimeseries(scope=data_scope(db, f), granularity=granularity, ma_window=ma_window, points=points)

    buckets: dict[date, list[date]] = defaultdict(list)
    for d in days:
        buckets[_bucket_start(d, granularity)].append(d)

    points = []
    for start in sorted(buckets):
        members = buckets[start]
        present = [totals[d] for d in members if d in totals]
        full_end = _bucket_end(start, granularity)
        full_len = (full_end - start).days + 1
        units = sum(t.units for t in present) if present else None
        points.append(
            TimeseriesPoint(
                period_start=start,
                period_end=full_end,
                days_in_period=len(members),
                days_with_data=len(present),
                is_partial=len(members) < full_len,
                units=units,
                revenue=round(sum(t.revenue for t in present), 2) if present else None,
                promo_units=sum(t.promo_units for t in present) if present else None,
                avg_daily_units=round(units / len(present), 2) if present else None,
                sma=None,
                ema=None,
            )
        )
    return SalesTimeseries(scope=data_scope(db, f), granularity=granularity, ma_window=ma_window, points=points)


# ---------------------------------------------------------------------------
# Product performance (ABC, velocity, variability, trend)
# ---------------------------------------------------------------------------


@dataclass
class _ProductAgg:
    units: int = 0
    revenue: float = 0.0
    days_with_sales: int = 0
    first_sale: date | None = None
    last_sale: date | None = None
    series: stats.SeriesAccumulator = field(default_factory=stats.SeriesAccumulator)


def product_performance(
    db: Session,
    f: SalesFilter,
    *,
    abc_metric: Literal["revenue", "units"] = "revenue",
    a_threshold: float = 0.80,
    b_threshold: float = 0.95,
    sort: Literal["rank", "units", "revenue", "sku", "trend"] = "rank",
    abc_class: str | None = None,
    velocity: str | None = None,
    limit: int = 100,
    offset: int = 0,
) -> ProductPerformanceReport:
    # Catalogue in scope: active products plus any product that has sales in the period.
    products = {
        p.id: p
        for p in db.scalars(
            select(Product).outerjoin(Category, Product.category_id == Category.id).where(*f.product_conditions())
        ).unique()
    }

    aggs: dict[int, _ProductAgg] = defaultdict(_ProductAgg)
    stmt = (
        select(
            SalesRecord.product_id,
            SalesRecord.sales_date,
            func.sum(SalesRecord.units_sold),
            func.sum(SalesRecord.revenue),
        )
        .where(*f.conditions())
        .group_by(SalesRecord.product_id, SalesRecord.sales_date)
        .order_by(SalesRecord.product_id, SalesRecord.sales_date)
    )
    for pid, d, units, revenue in db.execute(stmt):
        units = int(units or 0)
        a = aggs[pid]
        a.units += units
        a.revenue += _f(revenue)
        a.series.add((d - f.start).days, units)
        if units > 0:
            a.days_with_sales += 1
            a.first_sale = a.first_sale or d
            a.last_sale = d

    in_scope = [pid for pid, p in products.items() if p.is_active or pid in aggs]
    total_units = sum(aggs[pid].units for pid in in_scope if pid in aggs)
    total_revenue = sum(aggs[pid].revenue for pid in in_scope if pid in aggs)

    metric_values = [
        (products[pid].sku, (aggs[pid].revenue if abc_metric == "revenue" else aggs[pid].units) if pid in aggs else 0.0)
        for pid in in_scope
    ]
    abc = {r.key: r for r in stats.abc_classify(metric_values, a_threshold, b_threshold)}
    rates = {pid: (aggs[pid].units if pid in aggs else 0) / f.days for pid in in_scope}
    bands = stats.velocity_bands(list(rates.values()))

    items: list[ProductPerformance] = []
    for pid in in_scope:
        p = products[pid]
        a = aggs.get(pid, _ProductAgg())
        res = abc[p.sku]
        cv = stats.coefficient_of_variation(a.series)
        tr = stats.trend(a.series)
        items.append(
            ProductPerformance(
                rank=0,
                sku=p.sku,
                name=p.name,
                category=p.category.name if p.category else None,
                units=a.units,
                revenue=round(a.revenue, 2),
                unit_share=round(a.units / total_units, 4) if total_units else 0.0,
                revenue_share=round(a.revenue / total_revenue, 4) if total_revenue else 0.0,
                days_with_sales=a.days_with_sales,
                days_observed=a.series.n,
                avg_daily_units=round(rates[pid], 3),
                first_sale=a.first_sale,
                last_sale=a.last_sale,
                abc_class=res.abc_class,
                cumulative_share=round(res.cumulative_share, 4),
                velocity_class=stats.velocity_class(rates[pid], bands),
                cv=_r(cv, 3),
                xyz_class=stats.xyz_class(cv),
                trend_direction=tr.direction,
                trend_pct_per_30_days=_r(tr.pct_per_30_days),
            )
        )

    # Rank by the ABC metric (same order as the classification).
    order = {key: i for i, key in enumerate(abc)}
    items.sort(key=lambda it: order[it.sku])
    for i, it in enumerate(items, start=1):
        it.rank = i

    summary = []
    n = len(items)
    total_metric = sum(v for _, v in metric_values)
    for cls in ("A", "B", "C"):
        members = [it for it in items if it.abc_class == cls]
        value = sum((it.revenue if abc_metric == "revenue" else it.units) for it in members)
        summary.append(
            AbcClassSummary(
                abc_class=cls,
                skus=len(members),
                sku_share=round(len(members) / n, 4) if n else 0.0,
                value_share=round(value / total_metric, 4) if total_metric else 0.0,
            )
        )

    if abc_class:
        items = [it for it in items if it.abc_class == abc_class]
    if velocity:
        items = [it for it in items if it.velocity_class == velocity]
    if sort == "units":
        items.sort(key=lambda it: (-it.units, it.sku))
    elif sort == "revenue":
        items.sort(key=lambda it: (-it.revenue, it.sku))
    elif sort == "sku":
        items.sort(key=lambda it: it.sku)
    elif sort == "trend":
        items.sort(key=lambda it: (it.trend_pct_per_30_days is None, -(it.trend_pct_per_30_days or 0), it.sku))

    return ProductPerformanceReport(
        scope=data_scope(db, f),
        abc_metric=abc_metric,
        a_threshold=a_threshold,
        b_threshold=b_threshold,
        velocity_fast_min=_r(bands.fast_min, 3),
        velocity_slow_max=_r(bands.slow_max, 3),
        abc_summary=summary,
        total=len(items),
        limit=limit,
        offset=offset,
        items=items[offset : offset + limit],
    )


# ---------------------------------------------------------------------------
# Store and category performance
# ---------------------------------------------------------------------------


def group_performance(db: Session, f: SalesFilter, group_by: Literal["store", "category"]) -> GroupPerformanceReport:
    measures = (
        func.sum(SalesRecord.units_sold),
        func.sum(SalesRecord.revenue),
        func.count(distinct(case((SalesRecord.units_sold > 0, SalesRecord.product_id)))),
        func.count(SalesRecord.id),
    )
    if group_by == "store":
        stmt = (
            select(Store.code, Store.name, *measures)
            .join(Store, SalesRecord.store_id == Store.id)
            .where(*f.conditions())
            .group_by(Store.code, Store.name)
        )
    else:
        stmt = (
            select(Category.name, Category.name, *measures)
            .join(Product, SalesRecord.product_id == Product.id)
            .outerjoin(Category, Product.category_id == Category.id)
            .where(*f.conditions())
            .group_by(Category.name)
        )
    rows = db.execute(stmt).all()
    total_units = sum(int(r[2] or 0) for r in rows)
    total_revenue = sum(_f(r[3]) for r in rows)
    items = [
        GroupPerformance(
            key=key or "uncategorised",
            name=name or "Uncategorised",
            units=int(units or 0),
            revenue=round(_f(revenue), 2),
            unit_share=round(int(units or 0) / total_units, 4) if total_units else 0.0,
            revenue_share=round(_f(revenue) / total_revenue, 4) if total_revenue else 0.0,
            avg_daily_units=round(int(units or 0) / f.days, 2),
            skus_sold=int(skus or 0),
            records=int(records or 0),
        )
        for key, name, units, revenue, skus, records in rows
    ]
    items.sort(key=lambda g: (-g.revenue, g.key))
    return GroupPerformanceReport(scope=data_scope(db, f), group_by=group_by, items=items)


# ---------------------------------------------------------------------------
# Seasonality and promotions
# ---------------------------------------------------------------------------


def seasonality(db: Session, f: SalesFilter) -> SeasonalityReport:
    totals = daily_totals(db, f)
    overall = sum(t.units for t in totals.values()) / len(totals) if totals else None

    def indices(keyfunc, labels: dict[int, str]) -> list[SeasonalIndex]:
        groups: dict[int, list[int]] = defaultdict(list)
        for d, t in totals.items():
            groups[keyfunc(d)].append(t.units)
        out = []
        for key, label in labels.items():
            vals = groups.get(key, [])
            avg = sum(vals) / len(vals) if vals else None
            out.append(
                SeasonalIndex(
                    key=key,
                    label=label,
                    days_observed=len(vals),
                    avg_daily_units=_r(avg),
                    index=_r(avg / overall, 3) if avg is not None and overall else None,
                )
            )
        return out

    weekday = indices(lambda d: d.weekday(), dict(enumerate(WEEKDAYS)))
    month = indices(lambda d: d.month, {m: calendar.month_name[m] for m in range(1, 13)})
    months_seen = sum(1 for m in month if m.days_observed)
    note = (
        "Each calendar month is covered at least once."
        if months_seen == 12
        else f"Only {months_seen} of 12 calendar months have data; monthly indices are incomplete."
    )
    if f.days < 2 * 365 and months_seen:
        note += " With less than two years of history, a monthly index mixes seasonality with trend."

    promo_rows = db.execute(
        select(SalesRecord.on_promotion, func.sum(SalesRecord.units_sold), func.count(SalesRecord.id))
        .where(*f.conditions())
        .group_by(SalesRecord.on_promotion)
    ).all()
    by_flag = {bool(flag): (int(u or 0), int(n)) for flag, u, n in promo_rows}
    pu, pn = by_flag.get(True, (0, 0))
    nu, nn = by_flag.get(False, (0, 0))
    avg_p = pu / pn if pn else None
    avg_n = nu / nn if nn else None
    promotion = PromoEffect(
        promo_records=pn,
        non_promo_records=nn,
        avg_units_promo=_r(avg_p, 3),
        avg_units_non_promo=_r(avg_n, 3),
        uplift_ratio=_r(avg_p / avg_n, 3) if avg_p is not None and avg_n else None,
        note=(
            "Observed average units per store-SKU-day with and without a promotion flag. "
            "This is a descriptive comparison, not a causal estimate: promoted items and "
            "periods may differ in other ways."
        ),
    )
    return SeasonalityReport(
        scope=data_scope(db, f),
        overall_avg_daily_units=_r(overall),
        weekday=weekday,
        month=month,
        month_coverage_note=note,
        promotion=promotion,
    )
