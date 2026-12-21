"""
Inventory plans: combine a forecast run, the latest inventory snapshots and
supplier lead times into replenishment recommendations per store x SKU.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta

import numpy as np
from sqlalchemy import and_, case, func, insert, select
from sqlalchemy.orm import Session

from app.analytics.stats import abc_classify
from app.inventory.policy import STALE_SNAPSHOT_DAYS, STATUS_ORDER, PolicyInput, compute_policy
from app.inventory.schemas import (
    GroupSummary,
    InventoryPlanDetail,
    InventoryPlanItemOut,
    InventoryPlanOut,
    InventoryPlanRequest,
    PolicyFigures,
    WhatIfOut,
)
from app.models import (
    Category,
    ForecastModelScore,
    ForecastPoint,
    ForecastRun,
    ForecastSeries,
    ImportBatch,
    InventoryPlan,
    InventoryPlanItem,
    InventorySnapshot,
    Product,
    SalesRecord,
    Store,
    Supplier,
)


class PlanRequestError(ValueError):
    """The plan cannot be built (HTTP 422)."""


def _r(v: float | None, digits: int = 2) -> float | None:
    return None if v is None else round(float(v), digits)


def _source(synthetic: int, real: int, unknown: int) -> str:
    total = synthetic + real + unknown
    if total == 0:
        return "none"
    if synthetic == total:
        return "synthetic"
    if real == total:
        return "real"
    return "mixed"


# ---------------------------------------------------------------------------
# Building a plan
# ---------------------------------------------------------------------------


def _forecast_run(db: Session, run_id: int | None) -> ForecastRun:
    if run_id is None:
        run = db.scalars(
            select(ForecastRun).where(ForecastRun.status == "completed").order_by(ForecastRun.id.desc()).limit(1)
        ).first()
        if run is None:
            raise PlanRequestError("No completed forecast run exists. Run a forecast first (POST /api/v1/forecast/runs).")
        return run
    run = db.get(ForecastRun, run_id)
    if run is None:
        raise PlanRequestError(f"Forecast run {run_id} not found")
    if run.status != "completed":
        raise PlanRequestError(f"Forecast run {run_id} is {run.status}")
    return run


def _abc_classes(db: Session, product_ids: list[int], as_of, window_days: int) -> dict[int, str]:
    start = as_of - timedelta(days=window_days - 1)
    revenue = dict(
        db.execute(
            select(SalesRecord.product_id, func.coalesce(func.sum(SalesRecord.revenue), 0))
            .where(
                SalesRecord.product_id.in_(product_ids),
                SalesRecord.sales_date >= start,
                SalesRecord.sales_date <= as_of,
            )
            .group_by(SalesRecord.product_id)
        ).all()
    )
    results = abc_classify([(str(pid), float(revenue.get(pid, 0))) for pid in product_ids])
    return {int(r.key): r.abc_class for r in results}


def build_plan(db: Session, req: InventoryPlanRequest) -> InventoryPlan:
    run = _forecast_run(db, req.forecast_run_id)
    as_of = run.history_end

    series = db.execute(
        select(
            ForecastSeries.id,
            ForecastSeries.store_id,
            ForecastSeries.product_id,
            ForecastSeries.selection_reason,
            ForecastSeries.intermittent,
            ForecastSeries.history_mean_28,
            ForecastModelScore.rmse,
        )
        .outerjoin(
            ForecastModelScore,
            and_(
                ForecastModelScore.series_id == ForecastSeries.id,
                ForecastModelScore.model == ForecastSeries.selected_model,
            ),
        )
        .where(ForecastSeries.run_id == run.id)
    ).all()
    if not series:
        raise PlanRequestError(f"Forecast run {run.id} has no series")

    points: dict[int, list[float]] = defaultdict(list)
    for sid, value in db.execute(
        select(ForecastPoint.series_id, ForecastPoint.forecast)
        .join(ForecastSeries, ForecastSeries.id == ForecastPoint.series_id)
        .where(ForecastSeries.run_id == run.id)
        .order_by(ForecastPoint.series_id, ForecastPoint.forecast_date)
    ):
        points[sid].append(value)

    product_ids = sorted({s.product_id for s in series})
    products = {
        pid: (cost, lt, lt_std)
        for pid, cost, lt, lt_std in db.execute(
            select(Product.id, Product.unit_cost, Supplier.lead_time_days, Supplier.lead_time_std_days)
            .outerjoin(Supplier, Supplier.id == Product.supplier_id)
            .where(Product.id.in_(product_ids))
        )
    }
    abc = _abc_classes(db, product_ids, as_of, req.abc_window_days)

    # Latest snapshot on or before the plan date, per store x product.
    latest = (
        select(
            InventorySnapshot.store_id,
            InventorySnapshot.product_id,
            func.max(InventorySnapshot.snapshot_date).label("snapshot_date"),
        )
        .where(InventorySnapshot.snapshot_date <= as_of, InventorySnapshot.product_id.in_(product_ids))
        .group_by(InventorySnapshot.store_id, InventorySnapshot.product_id)
        .subquery()
    )
    snaps = {
        (s, p): (d, on_hand, on_order, synthetic)
        for s, p, d, on_hand, on_order, synthetic in db.execute(
            select(
                InventorySnapshot.store_id,
                InventorySnapshot.product_id,
                InventorySnapshot.snapshot_date,
                InventorySnapshot.on_hand,
                InventorySnapshot.on_order,
                ImportBatch.is_synthetic,
            )
            .join(
                latest,
                and_(
                    latest.c.store_id == InventorySnapshot.store_id,
                    latest.c.product_id == InventorySnapshot.product_id,
                    latest.c.snapshot_date == InventorySnapshot.snapshot_date,
                ),
            )
            .outerjoin(ImportBatch, ImportBatch.id == InventorySnapshot.import_batch_id)
        )
    }

    # Recorded sales after each snapshot (receipts are unknown, so on hand is an estimate).
    sales_after: dict[tuple[int, int], int] = defaultdict(int)
    if snaps:
        earliest = min(v[0] for v in snaps.values())
        for s, p, d, units in db.execute(
            select(SalesRecord.store_id, SalesRecord.product_id, SalesRecord.sales_date, SalesRecord.units_sold).where(
                SalesRecord.sales_date > earliest,
                SalesRecord.sales_date <= as_of,
                SalesRecord.product_id.in_(product_ids),
            )
        ):
            snap = snaps.get((s, p))
            if snap and d > snap[0]:
                sales_after[(s, p)] += units

    levels = req.service_levels.model_dump()
    items: list[dict] = []
    for sid, store_id, product_id, reason, intermittent, hist_mean, rmse in series:
        cost, lt, lt_std = products.get(product_id, (None, None, None))
        flags: list[str] = []
        if lt is None:
            lt = req.default_lead_time_days
            flags.append("lead_time_assumed")
        if lt_std is None:
            lt_std = 0.0
            flags.append("lead_time_variability_unknown")
        if reason != "backtest":
            flags.append("forecast_not_backtested")
        if intermittent:
            flags.append("intermittent_demand")

        snap = snaps.get((store_id, product_id))
        on_hand = on_order = None
        snap_date = snap_on_hand = sold_since = None
        if snap is not None:
            snap_date, snap_on_hand, snap_on_order, _ = snap
            sold_since = sales_after.get((store_id, product_id), 0)
            on_hand = max(0, snap_on_hand - sold_since)
            on_order = snap_on_order
            age = (as_of - snap_date).days
            if age > 0:
                flags.append("on_hand_estimated")
            if age > STALE_SNAPSHOT_DAYS:
                flags.append("stale_snapshot")

        abc_class = abc.get(product_id, "C")
        result = compute_policy(
            PolicyInput(
                forecast=np.asarray(points.get(sid, []), dtype=float),
                error_std=rmse,
                lead_time_days=float(lt),
                lead_time_std_days=float(lt_std),
                review_period_days=req.review_period_days,
                service_level=levels[abc_class],
                on_hand=on_hand,
                on_order=on_order or 0,
                excess_days=req.excess_days,
                unit_cost=float(cost) if cost is not None else None,
                history_mean_daily=hist_mean,
            )
        )
        if cost is None:
            flags.append("unit_cost_missing")
        items.append({
            "store_id": store_id,
            "product_id": product_id,
            "forecast_series_id": sid,
            "status": result.status,
            "flags": flags + result.flags,
            "abc_class": abc_class,
            "service_level": result.service_level,
            "z": round(result.z, 4),
            "lead_time_days": float(lt),
            "lead_time_std_days": float(lt_std),
            "review_period_days": req.review_period_days,
            "avg_daily_forecast": round(result.avg_daily_forecast, 3),
            "error_std": round(result.error_std, 3),
            "snapshot_date": snap_date,
            "snapshot_on_hand": snap_on_hand,
            "sales_since_snapshot": sold_since,
            "on_hand": on_hand,
            "on_order": on_order or 0,
            "unit_cost": float(cost) if cost is not None else None,
            "demand_lead_time": round(result.demand_lead_time, 2),
            "demand_protection": round(result.demand_protection, 2),
            "safety_stock_lead_time": round(result.safety_stock_lead_time, 2),
            "safety_stock": round(result.safety_stock, 2),
            "reorder_point": round(result.reorder_point, 2),
            "order_up_to": round(result.order_up_to, 2),
            "inventory_position": result.inventory_position,
            "days_of_cover": result.days_of_cover,
            "recommended_order_qty": result.recommended_order_qty,
            "recommended_order_value": result.recommended_order_value,
            "excess_units": round(result.excess_units, 2),
            "excess_value": result.excess_value,
            "inventory_value": round(on_hand * float(cost), 2) if on_hand is not None and cost is not None else None,
        })

    def total(key):
        values = [i[key] for i in items if i[key] is not None]
        return round(sum(values), 2) if values else None

    status_counts = {s: 0 for s in STATUS_ORDER}
    for i in items:
        status_counts[i["status"]] += 1
    snap_dates = [v[0] for v in snaps.values()]
    synth = sum(1 for v in snaps.values() if v[3] is True)
    real = sum(1 for v in snaps.values() if v[3] is False)
    unknown = sum(1 for v in snaps.values() if v[3] is None)

    plan = InventoryPlan(
        forecast_run_id=run.id,
        params=req.model_dump(exclude={"forecast_run_id"}),
        as_of=as_of,
        snapshot_date_min=min(snap_dates) if snap_dates else None,
        snapshot_date_max=max(snap_dates) if snap_dates else None,
        data_source=run.data_source,
        inventory_data_source=_source(synth, real, unknown),
        item_count=len(items),
        status_counts=status_counts,
        inventory_value=total("inventory_value"),
        recommended_order_units=sum(i["recommended_order_qty"] for i in items),
        recommended_order_value=total("recommended_order_value"),
        excess_value=total("excess_value"),
        message=None if snaps else "No inventory snapshots on or before the forecast date: every item is 'no_snapshot'.",
    )
    db.add(plan)
    db.flush()
    for i in items:
        i["plan_id"] = plan.id
    for start in range(0, len(items), 2000):
        db.execute(insert(InventoryPlanItem), items[start : start + 2000])
    db.commit()
    db.refresh(plan)
    return plan


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------


def _group(db: Session, plan_id: int, key_col, name_col, joins) -> list[GroupSummary]:
    stmt = select(
        key_col,
        name_col,
        InventoryPlanItem.status,
        func.count(InventoryPlanItem.id),
        func.sum(InventoryPlanItem.inventory_value),
        func.sum(InventoryPlanItem.recommended_order_qty),
        func.sum(InventoryPlanItem.recommended_order_value),
        func.sum(InventoryPlanItem.excess_value),
    ).select_from(InventoryPlanItem)
    for target, cond in joins:
        stmt = stmt.join(target, cond)
    rows = db.execute(
        stmt.where(InventoryPlanItem.plan_id == plan_id).group_by(key_col, name_col, InventoryPlanItem.status)
    ).all()
    groups: dict[str, dict] = {}
    for key, name, status, n, inv, units, order_value, excess in rows:
        g = groups.setdefault(
            key,
            {"key": key, "name": name, "items": 0, "status_counts": {s: 0 for s in STATUS_ORDER},
             "inventory_value": 0.0, "recommended_order_units": 0, "recommended_order_value": 0.0, "excess_value": 0.0},
        )
        g["items"] += n
        g["status_counts"][status] = n
        g["inventory_value"] += inv or 0
        g["recommended_order_units"] += int(units or 0)
        g["recommended_order_value"] += order_value or 0
        g["excess_value"] += excess or 0
    return [
        GroupSummary(**{**g, **{k: round(g[k], 2) for k in ("inventory_value", "recommended_order_value", "excess_value")}})
        for g in sorted(groups.values(), key=lambda g: g["key"])
    ]


def plan_detail(db: Session, plan: InventoryPlan) -> InventoryPlanDetail:
    by_store = _group(db, plan.id, Store.code, Store.name, [(Store, Store.id == InventoryPlanItem.store_id)])
    by_abc = _group(db, plan.id, InventoryPlanItem.abc_class, InventoryPlanItem.abc_class, [])
    for g in by_abc:
        g.name = f"Class {g.key}"

    notes: list[str] = []
    if "synthetic" in (plan.data_source, plan.inventory_data_source) or "mixed" in (
        plan.data_source, plan.inventory_data_source
    ):
        notes.append(
            "Built from synthetic sales and/or inventory data: the recommendations demonstrate the method, "
            "they are not real ordering advice."
        )
    params = plan.params
    sl = params.get("service_levels", {})
    notes.append(
        f"Service levels: A {sl.get('A')}, B {sl.get('B')}, C {sl.get('C')} (probability of no stockout per "
        f"replenishment cycle). Review every {params.get('review_period_days')} days."
    )
    notes.append(
        "Safety stock assumes daily forecast errors are independent; if errors persist for several days, "
        "the buffer is too small."
    )
    notes.append(
        "On hand is the latest snapshot minus recorded sales since then; deliveries received since the snapshot "
        "are not known. Minimum order quantities and case packs are not applied."
    )
    return InventoryPlanDetail(
        **InventoryPlanOut.model_validate(plan).model_dump(), by_store=by_store, by_abc=by_abc, notes=notes
    )


def _items_query():
    return (
        select(InventoryPlanItem, Store.code, Store.name, Product.sku, Product.name, Category.name, Supplier.code)
        .join(Store, Store.id == InventoryPlanItem.store_id)
        .join(Product, Product.id == InventoryPlanItem.product_id)
        .outerjoin(Category, Category.id == Product.category_id)
        .outerjoin(Supplier, Supplier.id == Product.supplier_id)
    )


def _item_out(row) -> InventoryPlanItemOut:
    item, store_code, store_name, sku, product_name, category, supplier = row
    data = {c.name: getattr(item, c.name) for c in InventoryPlanItem.__table__.columns}
    return InventoryPlanItemOut(
        **{k: v for k, v in data.items() if k in InventoryPlanItemOut.model_fields},
        store_code=store_code,
        store_name=store_name,
        sku=sku,
        product_name=product_name,
        category=category,
        supplier_code=supplier,
    )


_URGENCY = {s: i for i, s in enumerate(STATUS_ORDER)}


def list_items(
    db: Session,
    plan: InventoryPlan,
    *,
    statuses: list[str] | None,
    store: str | None,
    abc_class: str | None,
    search: str | None,
    sort: str,
    limit: int,
    offset: int,
) -> tuple[list[InventoryPlanItemOut], int]:
    stmt = _items_query().where(InventoryPlanItem.plan_id == plan.id)
    if statuses:
        stmt = stmt.where(InventoryPlanItem.status.in_(statuses))
    if store:
        stmt = stmt.where(Store.code == store)
    if abc_class:
        stmt = stmt.where(InventoryPlanItem.abc_class == abc_class)
    if search:
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        stmt = stmt.where(Product.sku.ilike(pattern, escape="\\") | Product.name.ilike(pattern, escape="\\"))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    urgency = case(_URGENCY, value=InventoryPlanItem.status, else_=len(_URGENCY))
    order = {
        "urgency": (urgency, InventoryPlanItem.days_of_cover.asc().nulls_last(), Store.code, Product.sku),
        "order_value": (InventoryPlanItem.recommended_order_value.desc().nulls_last(), Store.code, Product.sku),
        "excess_value": (InventoryPlanItem.excess_value.desc().nulls_last(), Store.code, Product.sku),
        "days_of_cover": (InventoryPlanItem.days_of_cover.asc().nulls_last(), Store.code, Product.sku),
        "sku": (Product.sku, Store.code),
    }[sort]
    rows = db.execute(stmt.order_by(*order).limit(limit).offset(offset)).all()
    return [_item_out(r) for r in rows], total


def item_detail(db: Session, plan: InventoryPlan, item_id: int) -> InventoryPlanItemOut | None:
    row = db.execute(
        _items_query().where(InventoryPlanItem.plan_id == plan.id, InventoryPlanItem.id == item_id)
    ).first()
    return _item_out(row) if row else None


def what_if(
    db: Session,
    plan: InventoryPlan,
    item_id: int,
    *,
    service_level: float | None,
    lead_time_days: float | None,
    lead_time_std_days: float | None,
    review_period_days: int | None,
) -> WhatIfOut | None:
    """Recalculate one plan item with different policy inputs, using the same forecast,
    forecast error and stock position as the plan. Nothing is saved."""
    item = db.get(InventoryPlanItem, item_id)
    if item is None or item.plan_id != plan.id:
        return None
    rmse = hist_mean = None
    forecast = np.zeros(0)
    if item.forecast_series_id is not None:
        row = db.execute(
            select(ForecastSeries.history_mean_28, ForecastModelScore.rmse)
            .outerjoin(
                ForecastModelScore,
                and_(
                    ForecastModelScore.series_id == ForecastSeries.id,
                    ForecastModelScore.model == ForecastSeries.selected_model,
                ),
            )
            .where(ForecastSeries.id == item.forecast_series_id)
        ).first()
        if row is not None:
            hist_mean, rmse = row
        forecast = np.asarray(
            db.scalars(
                select(ForecastPoint.forecast)
                .where(ForecastPoint.series_id == item.forecast_series_id)
                .order_by(ForecastPoint.forecast_date)
            ).all(),
            dtype=float,
        )

    inputs = {
        "service_level": item.service_level if service_level is None else service_level,
        "lead_time_days": item.lead_time_days if lead_time_days is None else lead_time_days,
        "lead_time_std_days": item.lead_time_std_days if lead_time_std_days is None else lead_time_std_days,
        "review_period_days": item.review_period_days if review_period_days is None else review_period_days,
    }
    result = compute_policy(
        PolicyInput(
            forecast=forecast,
            error_std=rmse,
            lead_time_days=float(inputs["lead_time_days"]),
            lead_time_std_days=float(inputs["lead_time_std_days"]),
            review_period_days=int(inputs["review_period_days"]),
            service_level=float(inputs["service_level"]),
            on_hand=item.on_hand,
            on_order=item.on_order or 0,
            excess_days=int(plan.params.get("excess_days", 60)),
            unit_cost=item.unit_cost,
            history_mean_daily=hist_mean,
        )
    )
    stored = PolicyFigures(
        **{k: getattr(item, k) for k in PolicyFigures.model_fields},
    )
    recalculated = PolicyFigures(
        **inputs,
        avg_daily_forecast=round(result.avg_daily_forecast, 3),
        error_std=round(result.error_std, 3),
        safety_stock_lead_time=round(result.safety_stock_lead_time, 2),
        safety_stock=round(result.safety_stock, 2),
        reorder_point=round(result.reorder_point, 2),
        order_up_to=round(result.order_up_to, 2),
        recommended_order_qty=result.recommended_order_qty,
        recommended_order_value=result.recommended_order_value,
        days_of_cover=result.days_of_cover,
        status=result.status,
    )
    return WhatIfOut(item_id=item.id, plan=stored, what_if=recalculated, flags=result.flags)


def order_rows(db: Session, plan: InventoryPlan) -> list[InventoryPlanItemOut]:
    """Items with something to order, grouped by supplier, then store and SKU."""
    rows = db.execute(
        _items_query()
        .where(InventoryPlanItem.plan_id == plan.id, InventoryPlanItem.recommended_order_qty > 0)
        .order_by(Supplier.code.asc().nulls_last(), Store.code, Product.sku)
    ).all()
    return [_item_out(r) for r in rows]
