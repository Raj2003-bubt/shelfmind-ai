"""
Forecast runs: load sales history, run the engine, store and read results.

Runs execute synchronously inside the request (about 9 s for 128 series with
three backtest folds on a laptop); background jobs are planned for production.
"""
from __future__ import annotations

import dataclasses
import statistics
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone

import numpy as np
from sqlalchemy import case, func, insert, select, tuple_
from sqlalchemy.orm import Session

from app.analytics.filters import FilterError, resolve_filter, data_scope
from app.forecasting import engine
from app.forecasting.models import ALL_MODELS, GBM_SPEC
from app.forecasting.schemas import (
    ForecastPointOut,
    ForecastRunDetail,
    ForecastRunOut,
    ForecastRunRequest,
    ForecastSeriesDetail,
    ForecastSeriesOut,
    ForecastTotals,
    HistoryPoint,
    ModelLeaderboardRow,
    ModelScoreOut,
    SelectedAccuracy,
    TotalsPoint,
)
from app.models import (
    Category,
    ForecastModelScore,
    ForecastPoint,
    ForecastRun,
    ForecastSeries,
    Product,
    SalesRecord,
    Store,
)

MAX_HISTORY_DAYS = 730
MAX_SERIES = 5000
SELECTED_NOTE = (
    "Accuracy of the model chosen for each series, measured on the same backtest windows used to "
    "choose it, so it is optimistic. Compare models with the leaderboard instead."
)


class ForecastRequestError(ValueError):
    """The request cannot be run with the available data (HTTP 422)."""


def _r(v: float | None, digits: int = 4) -> float | None:
    return None if v is None else round(float(v), digits)


# ---------------------------------------------------------------------------
# Running
# ---------------------------------------------------------------------------


def run_forecast(db: Session, req: ForecastRunRequest) -> ForecastRun:
    try:
        f = resolve_filter(
            db, start=None, end=None, store_codes=req.store_codes, skus=req.skus, category=req.category
        )
    except FilterError as exc:
        raise ForecastRequestError(str(exc)) from exc

    first = db.scalar(select(func.min(SalesRecord.sales_date)).where(*f.dimension_conditions()))
    if first is None:
        raise ForecastRequestError("No sales records match these filters")
    end = f.end
    start = max(first, end - timedelta(days=MAX_HISTORY_DAYS - 1))
    f = dataclasses.replace(f, start=start)
    n_days = f.days
    if n_days < engine.MIN_TRAIN_DAYS:
        raise ForecastRequestError(
            f"At least {engine.MIN_TRAIN_DAYS} days of sales history are needed; these filters have {n_days}"
        )

    rows = db.execute(
        select(SalesRecord.store_id, SalesRecord.product_id, SalesRecord.sales_date, SalesRecord.units_sold)
        .where(*f.conditions())
    ).all()
    keys = sorted({(s, p) for s, p, _, _ in rows})
    if len(keys) > MAX_SERIES:
        raise ForecastRequestError(
            f"{len(keys)} store x SKU series match; at most {MAX_SERIES} can be forecast in one run. Narrow the filters."
        )
    index = {k: i for i, k in enumerate(keys)}
    Y = np.full((len(keys), n_days), np.nan)
    for s, p, d, u in rows:
        Y[index[(s, p)], (d - start).days] = float(u)

    scope = data_scope(db, f)
    run = ForecastRun(
        status="running",
        horizon_days=req.horizon_days,
        backtest_folds_requested=req.backtest_folds,
        models=req.models,
        filters={"store_codes": list(f.store_codes), "skus": list(f.skus), "category": f.category},
        history_start=start,
        history_end=end,
        forecast_start=end + timedelta(days=1),
        forecast_end=end + timedelta(days=req.horizon_days),
        records=scope.records,
        synthetic_records=scope.synthetic_records,
        real_records=scope.real_records,
        unknown_source_records=scope.unknown_source_records,
        data_source=scope.data_source,
        series_count=len(keys),
    )
    db.add(run)
    db.commit()  # record the run before the long computation

    t0 = time.perf_counter()
    try:
        result = engine.run_engine(Y, start.weekday(), req.horizon_days, req.backtest_folds, req.models)
        _store_results(db, run, keys, Y, result)
        run.status = "completed"
        run.backtest_folds = result.folds
        run.interval_level = engine.INTERVAL_LEVEL
        run.interval_coverage = _r(result.interval_coverage)
        run.gbm_trained = result.gbm_trained if GBM_SPEC.key in req.models else None
        if result.folds < req.backtest_folds:
            run.message = (
                f"Only {result.folds} of {req.backtest_folds} backtest windows fit in the available history."
            )
    except engine.EngineError as exc:
        db.rollback()
        run.status, run.message = "failed", str(exc)
    except Exception:
        db.rollback()
        run.status, run.message = "failed", "Unexpected error while forecasting; see server logs."
        run.finished_at = datetime.now(timezone.utc)
        db.commit()
        raise
    run.finished_at = datetime.now(timezone.utc)
    run.duration_ms = int((time.perf_counter() - t0) * 1000)
    db.commit()
    db.refresh(run)
    return run


def _store_results(db: Session, run: ForecastRun, keys, Y: np.ndarray, result: engine.EngineResult) -> None:
    series_rows = []
    for sr in result.series:
        store_id, product_id = keys[sr.index]
        sel = sr.scores.get(sr.selected_model)
        recent = Y[sr.index, -28:]
        recent = recent[~np.isnan(recent)]
        series_rows.append(
            ForecastSeries(
                run_id=run.id,
                store_id=store_id,
                product_id=product_id,
                selected_model=sr.selected_model,
                selection_reason=sr.selection_reason,
                observed_days=sr.observed_days,
                intermittent=sr.intermittent,
                history_mean_28=_r(recent.mean()) if recent.size else None,
                forecast_total=_r(sr.forecast.sum()),
                has_interval=sr.lower is not None,
                mae=_r(sel.mae) if sel else None,
                wape=_r(sel.wape) if sel else None,
                bias=_r(sel.bias) if sel else None,
                mase=_r(sel.mase) if sel else None,
            )
        )
    db.add_all(series_rows)
    db.flush()

    dates = [run.forecast_start + timedelta(days=h) for h in range(result.horizon)]
    points, scores = [], []
    for row, sr in zip(series_rows, result.series):
        for h, d in enumerate(dates):
            points.append({
                "series_id": row.id,
                "forecast_date": d,
                "forecast": round(float(sr.forecast[h]), 4),
                "lower": round(float(sr.lower[h]), 4) if sr.lower is not None else None,
                "upper": round(float(sr.upper[h]), 4) if sr.upper is not None else None,
            })
        for sc in sr.scores.values():
            scores.append({
                "series_id": row.id,
                "model": sc.model,
                "n_points": sc.n_points,
                "abs_error": sc.abs_error,
                "sq_error": sc.sq_error,
                "error": sc.error,
                "actual": sc.actual,
                "mae": _r(sc.mae),
                "rmse": _r(sc.rmse),
                "wape": _r(sc.wape),
                "bias": _r(sc.bias),
                "mase": _r(sc.mase),
            })
    for chunk_start in range(0, len(points), 5000):
        db.execute(insert(ForecastPoint), points[chunk_start : chunk_start + 5000])
    if scores:
        db.execute(insert(ForecastModelScore), scores)


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------


def run_detail(db: Session, run: ForecastRun) -> ForecastRunDetail:
    base = ForecastRunOut.model_validate(run).model_dump()
    leaderboard: list[ModelLeaderboardRow] = []
    selected_accuracy = None
    notes: list[str] = []

    agg = db.execute(
        select(
            ForecastModelScore.model,
            func.count(ForecastModelScore.id),
            func.sum(ForecastModelScore.n_points),
            func.sum(ForecastModelScore.abs_error),
            func.sum(ForecastModelScore.sq_error),
            func.sum(ForecastModelScore.error),
            func.sum(ForecastModelScore.actual),
        )
        .join(ForecastSeries, ForecastSeries.id == ForecastModelScore.series_id)
        .where(ForecastSeries.run_id == run.id)
        .group_by(ForecastModelScore.model)
    ).all()
    mase_by_model: dict[str, list[float]] = defaultdict(list)
    for model, mase in db.execute(
        select(ForecastModelScore.model, ForecastModelScore.mase)
        .join(ForecastSeries, ForecastSeries.id == ForecastModelScore.series_id)
        .where(ForecastSeries.run_id == run.id, ForecastModelScore.mase.is_not(None))
    ):
        mase_by_model[model].append(mase)
    wins = dict(
        db.execute(
            select(ForecastSeries.selected_model, func.count(ForecastSeries.id))
            .where(ForecastSeries.run_id == run.id)
            .group_by(ForecastSeries.selected_model)
        ).all()
    )

    def wape_of(abs_e, act):
        return abs_e / act if act else None

    stats = {m: (n_series, n, abs_e, sq_e, err, act) for m, n_series, n, abs_e, sq_e, err, act in agg}
    snaive = stats.get("seasonal_naive")
    snaive_wape = wape_of(snaive[2], snaive[5]) if snaive else None
    for model in [m for m in ALL_MODELS if m in stats]:
        n_series, n, abs_e, sq_e, err, act = stats[model]
        wape = wape_of(abs_e, act)
        leaderboard.append(
            ModelLeaderboardRow(
                model=model,
                name=ALL_MODELS[model].name,
                series_evaluated=n_series,
                points=n,
                mae=_r(abs_e / n) if n else None,
                rmse=_r((sq_e / n) ** 0.5) if n else None,
                wape=_r(wape),
                bias=_r(err / act) if act else None,
                mase_median=_r(statistics.median(mase_by_model[model])) if mase_by_model[model] else None,
                skill_vs_seasonal_naive=_r(1 - wape / snaive_wape) if wape is not None and snaive_wape else None,
                series_selected=wins.get(model, 0),
            )
        )

    sel = db.execute(
        select(
            func.count(ForecastModelScore.id),
            func.sum(ForecastModelScore.abs_error),
            func.sum(ForecastModelScore.error),
            func.sum(ForecastModelScore.actual),
        )
        .join(ForecastSeries, ForecastSeries.id == ForecastModelScore.series_id)
        .where(ForecastSeries.run_id == run.id, ForecastModelScore.model == ForecastSeries.selected_model)
    ).one()
    if sel[0]:
        selected_accuracy = SelectedAccuracy(
            series_evaluated=sel[0],
            wape=_r(wape_of(sel[1], sel[3])),
            bias=_r(sel[2] / sel[3]) if sel[3] else None,
            note=SELECTED_NOTE,
        )

    totals = db.execute(
        select(
            func.sum(ForecastSeries.forecast_total),
            func.sum(ForecastSeries.history_mean_28),
            func.sum(case((ForecastSeries.intermittent.is_(True), 1), else_=0)),
            func.sum(case((ForecastSeries.has_interval.is_(False), 1), else_=0)),
        ).where(ForecastSeries.run_id == run.id)
    ).one()
    forecast_total = totals[0]
    history_avg = _history_avg_daily_28(db, run)

    if run.data_source in ("synthetic", "mixed"):
        notes.append(
            "Trained on synthetic data: accuracy figures describe the generated dataset, not real business demand."
        )
    notes.append(
        "Forecasts are of recorded sales. Days when an item was out of stock understate true demand, "
        "so forecasts can be low for items that often stock out."
    )
    notes.append("Promotions are not used as an input; forecasts assume a normal (non-promotion) mix.")
    if run.interval_coverage is not None and run.interval_level is not None:
        notes.append(
            f"The {round(run.interval_level * 100)}% intervals contained {round(run.interval_coverage * 100)}% "
            "of actuals in out-of-fold backtests."
        )

    return ForecastRunDetail(
        **base,
        leaderboard=leaderboard,
        selected_accuracy=selected_accuracy,
        history_avg_daily_units_28=_r(history_avg, 2),
        forecast_avg_daily_units=_r(forecast_total / run.horizon_days, 2) if forecast_total is not None else None,
        forecast_total_units=_r(forecast_total, 2),
        intermittent_series=int(totals[2] or 0),
        series_without_interval=int(totals[3] or 0),
        notes=notes,
    )


def _series_pairs(run_id: int):
    return select(ForecastSeries.store_id, ForecastSeries.product_id).where(ForecastSeries.run_id == run_id)


def _history_avg_daily_28(db: Session, run: ForecastRun) -> float | None:
    if run.history_end is None:
        return None
    start = run.history_end - timedelta(days=27)
    units = db.scalar(
        select(func.sum(SalesRecord.units_sold)).where(
            SalesRecord.sales_date >= start,
            SalesRecord.sales_date <= run.history_end,
            tuple_(SalesRecord.store_id, SalesRecord.product_id).in_(_series_pairs(run.id)),
        )
    )
    return float(units) / 28 if units is not None else None


def _series_query():
    return (
        select(ForecastSeries, Store.code, Store.name, Product.sku, Product.name, Category.name)
        .join(Store, Store.id == ForecastSeries.store_id)
        .join(Product, Product.id == ForecastSeries.product_id)
        .outerjoin(Category, Category.id == Product.category_id)
    )


def _series_out(row, horizon: int) -> ForecastSeriesOut:
    s, store_code, store_name, sku, product_name, category = row
    return ForecastSeriesOut(
        id=s.id,
        store_code=store_code,
        store_name=store_name,
        sku=sku,
        product_name=product_name,
        category=category,
        selected_model=s.selected_model,
        selection_reason=s.selection_reason,
        observed_days=s.observed_days,
        intermittent=s.intermittent,
        history_mean_28=s.history_mean_28,
        forecast_total=round(s.forecast_total, 2),
        forecast_avg_daily=round(s.forecast_total / horizon, 3),
        has_interval=s.has_interval,
        mae=s.mae,
        wape=s.wape,
        bias=s.bias,
        mase=s.mase,
    )


SERIES_SORTS = {
    "forecast": (ForecastSeries.forecast_total.desc(), Store.code, Product.sku),
    "wape": (ForecastSeries.wape.desc().nulls_last(), Store.code, Product.sku),
    "sku": (Product.sku, Store.code),
    "store": (Store.code, Product.sku),
}


def list_series(
    db: Session,
    run: ForecastRun,
    *,
    store: str | None,
    sku: str | None,
    category: str | None,
    model: str | None,
    search: str | None,
    sort: str,
    limit: int,
    offset: int,
) -> tuple[list[ForecastSeriesOut], int]:
    stmt = _series_query().where(ForecastSeries.run_id == run.id)
    if store:
        stmt = stmt.where(Store.code == store)
    if sku:
        stmt = stmt.where(Product.sku == sku)
    if category:
        stmt = stmt.where(func.lower(Category.name) == category.lower())
    if model:
        stmt = stmt.where(ForecastSeries.selected_model == model)
    if search:
        escaped = search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        pattern = f"%{escaped}%"
        stmt = stmt.where(Product.sku.ilike(pattern, escape="\\") | Product.name.ilike(pattern, escape="\\"))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(stmt.order_by(*SERIES_SORTS[sort]).limit(limit).offset(offset)).all()
    return [_series_out(r, run.horizon_days) for r in rows], total


def series_detail(db: Session, run: ForecastRun, series_id: int, history_days: int) -> ForecastSeriesDetail | None:
    row = db.execute(
        _series_query().where(ForecastSeries.run_id == run.id, ForecastSeries.id == series_id)
    ).first()
    if row is None:
        return None
    s = row[0]
    scores = db.scalars(select(ForecastModelScore).where(ForecastModelScore.series_id == s.id)).all()
    order = list(ALL_MODELS)
    scores = sorted(scores, key=lambda sc: order.index(sc.model) if sc.model in order else len(order))

    start = run.history_end - timedelta(days=history_days - 1)
    recorded = dict(
        db.execute(
            select(SalesRecord.sales_date, SalesRecord.units_sold).where(
                SalesRecord.store_id == s.store_id,
                SalesRecord.product_id == s.product_id,
                SalesRecord.sales_date >= start,
                SalesRecord.sales_date <= run.history_end,
            )
        ).all()
    )
    history = [
        HistoryPoint(date=d, units=float(recorded[d]) if d in recorded else None)
        for d in (start + timedelta(days=i) for i in range(history_days))
    ]
    points = db.scalars(
        select(ForecastPoint).where(ForecastPoint.series_id == s.id).order_by(ForecastPoint.forecast_date)
    ).all()
    return ForecastSeriesDetail(
        run_id=run.id,
        series=_series_out(row, run.horizon_days),
        interval_level=run.interval_level,
        scores=[
            ModelScoreOut(
                model=sc.model,
                name=ALL_MODELS[sc.model].name if sc.model in ALL_MODELS else sc.model,
                n_points=sc.n_points,
                mae=sc.mae,
                rmse=sc.rmse,
                wape=sc.wape,
                bias=sc.bias,
                mase=sc.mase,
                selected=sc.model == s.selected_model,
            )
            for sc in scores
        ],
        history=history,
        forecast=[
            ForecastPointOut(date=p.forecast_date, forecast=p.forecast, lower=p.lower, upper=p.upper)
            for p in points
        ],
    )


def run_totals(db: Session, run: ForecastRun, history_days: int) -> ForecastTotals:
    start = run.history_end - timedelta(days=history_days - 1)
    recorded = dict(
        db.execute(
            select(SalesRecord.sales_date, func.sum(SalesRecord.units_sold))
            .where(
                SalesRecord.sales_date >= start,
                SalesRecord.sales_date <= run.history_end,
                tuple_(SalesRecord.store_id, SalesRecord.product_id).in_(_series_pairs(run.id)),
            )
            .group_by(SalesRecord.sales_date)
        ).all()
    )
    forecast = db.execute(
        select(ForecastPoint.forecast_date, func.sum(ForecastPoint.forecast))
        .join(ForecastSeries, ForecastSeries.id == ForecastPoint.series_id)
        .where(ForecastSeries.run_id == run.id)
        .group_by(ForecastPoint.forecast_date)
        .order_by(ForecastPoint.forecast_date)
    ).all()
    return ForecastTotals(
        run_id=run.id,
        series_count=run.series_count,
        history=[
            TotalsPoint(date=d, units=float(recorded[d]) if d in recorded else None)
            for d in (start + timedelta(days=i) for i in range(history_days))
        ],
        forecast=[TotalsPoint(date=d, units=round(float(u), 2)) for d, u in forecast],
        note=(
            "Totals add up the series forecasts. Intervals are per series only: adding interval bounds "
            "would overstate the uncertainty of the total."
        ),
    )
