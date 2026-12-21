"use client";

import React, { useEffect, useState } from "react";
import { AnalyticsIcon, RefreshIcon } from "../Icons";
import { DataSourceBadge, Kpi, Notice, Panel, SELECT_CLS, Segmented, StatusCard } from "./ui";
import {
  type DataScope,
  type FilterOptions,
  type GroupPerformance,
  type Granularity,
  type ProductPerformance,
  type SalesAnalyticsBundle,
  fetchFilterOptions,
  fetchSalesAnalytics,
  shiftIsoDate,
} from "../../lib/analytics";
import { SalesTrendChart } from "./SalesTrendChart";
import {
  fmtDate,
  fmtDec,
  fmtInt,
  fmtMoney,
  fmtPctChange,
  fmtShare,
} from "./format";

const PERIODS = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
  { days: 365, label: "1Y" },
] as const;
type PeriodDays = (typeof PERIODS)[number]["days"];

const GRANULARITIES: Granularity[] = ["day", "week", "month"];
const TABLE_ROWS = 15;

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error.";
}

/* ------------------------------------------------------------------ */
/* Data-source labelling                                               */
/* ------------------------------------------------------------------ */

function DataSourceBanner({ scope }: { scope: DataScope }) {
  if (scope.data_source === "synthetic") {
    return (
      <Notice title="SYNTHETIC DATA" tone="amber">
        <p>
          Every figure below is computed from generated sample data ({fmtInt(scope.synthetic_records)} records), not
          from real sales. The calculations are real; the business results are not. Do not use them for decisions.
        </p>
      </Notice>
    );
  }
  if (scope.data_source === "mixed") {
    return (
      <Notice title="MIXED DATA SOURCES" tone="rose">
        <p>
          This period combines {fmtInt(scope.real_records)} imported records with {fmtInt(scope.synthetic_records)}{" "}
          synthetic records
          {scope.unknown_source_records > 0 ? ` and ${fmtInt(scope.unknown_source_records)} of unknown origin` : ""}.
          Totals are not reliable business figures until the synthetic rows are removed.
        </p>
      </Notice>
    );
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

function ShareBars({ items, emptyText }: { items: GroupPerformance[]; emptyText: string }) {
  if (items.length === 0) return <p className="text-xs text-slate-500">{emptyText}</p>;
  // Ordered by the units share the bars show.
  const sorted = [...items].sort((a, b) => b.units - a.units || a.key.localeCompare(b.key));
  const max = Math.max(...sorted.map((g) => g.unit_share), 0.0001);
  return (
    <ul className="space-y-3">
      {sorted.map((g) => (
        <li key={g.key} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-xs">
            <span className="text-slate-200 truncate" title={g.name}>
              {g.name}
              {g.key !== g.name && <span className="text-slate-500 font-mono"> · {g.key}</span>}
            </span>
            <span className="text-slate-400 tabular-nums whitespace-nowrap">
              {fmtInt(g.units)} u · {fmtShare(g.unit_share)}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div className="h-full rounded-full bg-indigo-500" style={{ width: `${(g.unit_share / max) * 100}%` }} />
          </div>
          <p className="text-[11px] text-slate-500 tabular-nums">
            Revenue {fmtMoney(g.revenue)} ({fmtShare(g.revenue_share)}) · {fmtDec(g.avg_daily_units)} units/day ·{" "}
            {g.skus_sold} SKUs sold
          </p>
        </li>
      ))}
    </ul>
  );
}

const ABC_STYLE: Record<string, { cls: string; text: string }> = {
  A: { cls: "text-emerald-400", text: "Top revenue contributors" },
  B: { cls: "text-sky-400", text: "Middle contributors" },
  C: { cls: "text-amber-400", text: "Long tail" },
};

const TREND_CLS: Record<string, string> = {
  growing: "text-emerald-400",
  declining: "text-rose-400",
  stable: "text-slate-300",
  insufficient_data: "text-slate-500",
};

function ProductTable({ items, total }: { items: ProductPerformance[]; total: number }) {
  const [showAll, setShowAll] = useState(false);
  const rows = showAll ? items : items.slice(0, TABLE_ROWS);
  if (items.length === 0) return <p className="text-xs text-slate-500">No products in scope.</p>;
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto -mx-1">
        <table className="w-full min-w-[760px] text-xs">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
              <th className="py-2 px-1 font-semibold">#</th>
              <th className="py-2 px-1 font-semibold">SKU</th>
              <th className="py-2 px-1 font-semibold">Product</th>
              <th className="py-2 px-1 font-semibold text-right">Units</th>
              <th className="py-2 px-1 font-semibold text-right">Revenue</th>
              <th className="py-2 px-1 font-semibold text-right">Units/day</th>
              <th className="py-2 px-1 font-semibold text-center">ABC</th>
              <th className="py-2 px-1 font-semibold">Velocity</th>
              <th className="py-2 px-1 font-semibold text-center" title="Demand variability: X stable, Y variable, Z erratic">
                XYZ
              </th>
              <th className="py-2 px-1 font-semibold text-right" title="Linear trend, % of mean per 30 days">
                Trend
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.sku} className="border-b border-slate-800/60 hover:bg-slate-800/30">
                <td className="py-2 px-1 text-slate-500 tabular-nums">{p.rank}</td>
                <td className="py-2 px-1 font-mono text-slate-300">{p.sku}</td>
                <td className="py-2 px-1 text-slate-200">
                  <span className="block truncate max-w-[220px]" title={p.name}>
                    {p.name}
                  </span>
                  <span className="text-[11px] text-slate-500">{p.category ?? "Uncategorised"}</span>
                </td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtInt(p.units)}</td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-200">
                  {fmtMoney(p.revenue)}
                  <span className="block text-[11px] text-slate-500">{fmtShare(p.revenue_share)}</span>
                </td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtDec(p.avg_daily_units, 2)}</td>
                <td className={`py-2 px-1 text-center font-bold ${ABC_STYLE[p.abc_class]?.cls ?? "text-slate-300"}`}>
                  {p.abc_class}
                </td>
                <td className="py-2 px-1 text-slate-300">{p.velocity_class.replace("_", " ")}</td>
                <td className="py-2 px-1 text-center text-slate-300" title={p.cv !== null ? `CV ${fmtDec(p.cv, 2)}` : undefined}>
                  {p.xyz_class ?? "—"}
                </td>
                <td className={`py-2 px-1 text-right tabular-nums ${TREND_CLS[p.trend_direction] ?? "text-slate-300"}`}>
                  {p.trend_direction === "insufficient_data" ? "too little data" : fmtPctChange(p.trend_pct_per_30_days)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          Showing {rows.length} of {total} SKUs
          {items.length < total ? ` (first ${items.length} loaded)` : ""}.
        </span>
        {items.length > TABLE_ROWS && (
          <button
            type="button"
            onClick={() => setShowAll((s) => !s)}
            className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
          >
            {showAll ? `Show top ${TABLE_ROWS}` : `Show all ${items.length}`}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Report body                                                         */
/* ------------------------------------------------------------------ */

function Report({ data }: { data: SalesAnalyticsBundle }) {
  const { summary, timeseries, products, stores, categories, seasonality } = data;
  const cur = summary.current;
  const prev = summary.previous;
  const hasPrevious = prev.records > 0;

  if (summary.scope.records === 0) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900/80 border border-slate-800 text-center text-sm text-slate-400">
        No sales records match these filters in this period.
      </div>
    );
  }

  const velocityCounts = products.items.reduce<Record<string, number>>((acc, p) => {
    acc[p.velocity_class] = (acc[p.velocity_class] ?? 0) + 1;
    return acc;
  }, {});
  const promo = seasonality.promotion;
  const maxWeekday = Math.max(...seasonality.weekday.map((w) => w.index ?? 0), 1);

  return (
    <>
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi label="Units sold" value={fmtInt(cur.units)} change={hasPrevious ? summary.units_change_pct : null} />
        <Kpi label="Revenue" value={fmtMoney(cur.revenue)} change={hasPrevious ? summary.revenue_change_pct : null} />
        <Kpi label="Avg units / day" value={fmtDec(cur.avg_daily_units)} hint={`${cur.days_with_data} of ${summary.scope.days} days have data`} />
        <Kpi label="Active SKUs · stores" value={`${cur.active_skus} · ${cur.active_stores}`} hint="With at least one unit sold" />
        <Kpi label="Units on promotion" value={fmtShare(cur.promo_unit_share)} hint="Share of units sold on promo days" />
      </div>
      <p className="text-[11px] text-slate-500 -mt-2">
        {hasPrevious
          ? `Change compares with the previous ${summary.scope.days} days (${fmtDate(prev.start)} – ${fmtDate(prev.end)}).`
          : "No records in the previous equal-length period, so no comparison is shown."}{" "}
        Revenue is shown in the currency units it was imported in.
      </p>

      {/* Trend */}
      <Panel
        title="Units sold over time"
        subtitle={`${fmtDate(timeseries.scope.start)} – ${fmtDate(timeseries.scope.end)} · ${timeseries.points.length} ${timeseries.granularity}s`}
        aside={
          <span className="text-[11px] text-slate-500 font-mono flex items-center gap-1.5">
            <AnalyticsIcon className="w-3.5 h-3.5 text-indigo-400" />
            GET /analytics/sales/timeseries
          </span>
        }
      >
        <SalesTrendChart points={timeseries.points} granularity={timeseries.granularity} maWindow={timeseries.ma_window} />
      </Panel>

      {/* ABC */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(["A", "B", "C"] as const).map((cls) => {
          const s = products.abc_summary.find((c) => c.abc_class === cls);
          return (
            <div key={cls} className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
              <div className="flex items-center justify-between">
                <h4 className={`text-xs font-bold uppercase tracking-wider ${ABC_STYLE[cls].cls}`}>
                  Class {cls} · {ABC_STYLE[cls].text}
                </h4>
                <span className="text-xs font-bold text-slate-200">{s ? s.skus : 0} SKUs</span>
              </div>
              <p className="text-xs text-slate-400 mt-2 tabular-nums">
                {fmtShare(s?.sku_share ?? 0)} of SKUs · {fmtShare(s?.value_share ?? 0)} of {products.abc_metric}
              </p>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500 -mt-2">
        ABC by {products.abc_metric}: A while cumulative share before the SKU is under{" "}
        {fmtShare(products.a_threshold, 0)}, B under {fmtShare(products.b_threshold, 0)}, otherwise C. Velocity mix
        of loaded SKUs: {fmtInt(velocityCounts.fast ?? 0)} fast, {fmtInt(velocityCounts.steady ?? 0)} steady,{" "}
        {fmtInt(velocityCounts.slow ?? 0)} slow, {fmtInt(velocityCounts.no_sales ?? 0)} without sales.
      </p>

      <Panel title="Product performance" subtitle="Ranked by revenue contribution">
        <ProductTable items={products.items} total={products.total} />
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="By store" subtitle="Share of units in the selected scope">
          <ShareBars items={stores.items} emptyText="No store data." />
        </Panel>
        <Panel title="By category" subtitle="Share of units in the selected scope">
          <ShareBars items={categories.items} emptyText="No category data." />
        </Panel>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Panel title="Weekday pattern" subtitle="Average daily units on each weekday ÷ average day (1.00 = average)">
          <ul className="space-y-2">
            {seasonality.weekday.map((w) => (
              <li key={w.key} className="grid grid-cols-[2.5rem_1fr_6rem] items-center gap-3 text-xs">
                <span className="text-slate-300">{w.label.slice(0, 3)}</span>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  {w.index !== null && (
                    <div
                      className={`h-full rounded-full ${w.index >= 1 ? "bg-sky-400" : "bg-slate-500"}`}
                      style={{ width: `${(w.index / maxWeekday) * 100}%` }}
                    />
                  )}
                </div>
                <span className="text-right tabular-nums text-slate-400">
                  {w.index === null ? "no data" : `${fmtDec(w.index, 2)} · ${w.days_observed}d`}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-slate-500">{seasonality.month_coverage_note}</p>
        </Panel>

        <Panel title="Promotion comparison" subtitle="Average units per store × SKU × day">
          {promo.promo_records === 0 ? (
            <p className="text-xs text-slate-500">No promotion days in scope.</p>
          ) : (
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-[11px] text-slate-400">On promotion</p>
                <p className="text-lg font-bold text-slate-100 tabular-nums">{fmtDec(promo.avg_units_promo, 2)}</p>
                <p className="text-[11px] text-slate-500">{fmtInt(promo.promo_records)} records</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-[11px] text-slate-400">Not on promotion</p>
                <p className="text-lg font-bold text-slate-100 tabular-nums">{fmtDec(promo.avg_units_non_promo, 2)}</p>
                <p className="text-[11px] text-slate-500">{fmtInt(promo.non_promo_records)} records</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <p className="text-[11px] text-slate-400">Ratio</p>
                <p className="text-lg font-bold text-sky-300 tabular-nums">
                  {promo.uplift_ratio === null ? "—" : `${fmtDec(promo.uplift_ratio, 2)}×`}
                </p>
                <p className="text-[11px] text-slate-500">promo ÷ non-promo</p>
              </div>
            </div>
          )}
          <p className="text-[11px] text-slate-500">{promo.note}</p>
        </Panel>
      </div>

      <p className="text-[11px] text-slate-500">
        Formulas and assumptions: <span className="font-mono">docs/analytics-methodology.md</span>. Days without
        records count as no data, not zero sales; stockout days understate true demand.
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Container: filters + fetching                                       */
/* ------------------------------------------------------------------ */

/**
 * Sales analytics backed by the ShelfMind API. Rendered only when
 * NEXT_PUBLIC_API_URL is configured (see SalesAnalyticsSection).
 */
export function LiveSalesAnalytics() {
  const [optionsReload, setOptionsReload] = useState(0);
  const [options, setOptions] = useState<Loaded<FilterOptions> | null>(null);

  const [period, setPeriod] = useState<PeriodDays>(90);
  const [store, setStore] = useState("");
  const [category, setCategory] = useState("");
  const [granularity, setGranularity] = useState<Granularity>("day");
  const [reload, setReload] = useState(0);
  const [report, setReport] = useState<Loaded<SalesAnalyticsBundle> | null>(null);

  // Filter options (data coverage, stores, categories).
  const optionsKey = String(optionsReload);
  useEffect(() => {
    const controller = new AbortController();
    fetchFilterOptions(controller.signal)
      .then((data) => setOptions({ key: optionsKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setOptions({ key: optionsKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [optionsKey]);

  const optionsReady = options && options.key === optionsKey && "data" in options ? options.data : null;
  const latest = optionsReady?.dataSummary.sales_date_max ?? null;
  const end = latest;
  const start = latest ? shiftIsoDate(latest, -(period - 1)) : null;

  // Analytics report for the current filters. The request key identifies the
  // filters, so "loading" is simply "the stored result is for another key".
  const reportKey = JSON.stringify({ start, end, store, category, granularity, reload });
  useEffect(() => {
    if (!start || !end) return;
    const controller = new AbortController();
    fetchSalesAnalytics(
      { start, end, stores: store ? [store] : undefined, category: category || undefined },
      granularity,
      controller.signal,
    )
      .then((data) => setReport({ key: reportKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setReport({ key: reportKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [reportKey, start, end, store, category, granularity]);

  const loading = report === null || report.key !== reportKey;
  const shown = report && "data" in report ? report.data : null;
  const reportError = !loading && report && "error" in report ? report.error : null;

  /* --- states before a report can be requested --- */
  if (options === null || options.key !== optionsKey) {
    return <StatusCard text="Connecting to the analytics API…" spinning />;
  }
  if ("error" in options) {
    return (
      <StatusCard
        text={`Could not load analytics: ${options.error}`}
        actionLabel="Retry"
        onAction={() => setOptionsReload((n) => n + 1)}
        tone="error"
      />
    );
  }
  if (!latest) {
    return (
      <StatusCard text="The database has no sales records yet. Import sales data (POST /api/v1/imports/sales) to see analytics here." />
    );
  }

  const scope = shown?.summary.scope;

  return (
    <div className="space-y-6">
      {/* Header + filters */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                LIVE API
              </span>
              {scope && <DataSourceBadge source={scope.data_source} />}
            </div>
            <h2 className="font-display text-2xl text-slate-50">Sales Velocity &amp; Historical Demand Analytics</h2>
            <p className="text-xs text-slate-400 tabular-nums">
              {start && end ? `${fmtDate(start)} – ${fmtDate(end)} (${period} days, ending on the latest day with data)` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReload((n) => n + 1)}
            disabled={loading}
            className="self-start inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Loading…" : "Refresh"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Period"
            value={period}
            onChange={setPeriod}
            options={PERIODS.map((p) => ({ value: p.days, label: p.label }))}
          />
          <Segmented
            label="Granularity"
            value={granularity}
            onChange={setGranularity}
            options={GRANULARITIES.map((g) => ({ value: g, label: g[0].toUpperCase() + g.slice(1) }))}
          />
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Store
            <select value={store} onChange={(e) => setStore(e.target.value)} className={SELECT_CLS}>
              <option value="">All stores</option>
              {optionsReady!.stores.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-400">
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={SELECT_CLS}>
              <option value="">All categories</option>
              {optionsReady!.categories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {scope && <DataSourceBanner scope={scope} />}

      {reportError && (
        <StatusCard text={`Could not load analytics: ${reportError}`} actionLabel="Retry" onAction={() => setReload((n) => n + 1)} tone="error" />
      )}

      {shown ? (
        <div className={`space-y-6 transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
          <Report data={shown} />
        </div>
      ) : (
        !reportError && <StatusCard text="Loading analytics…" spinning />
      )}
    </div>
  );
}
