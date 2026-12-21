"use client";

import React, { useEffect, useState } from "react";
import type { TabKey } from "../Sidebar";
import { type Overview, fetchOverview } from "../../lib/operations";
import { DataSourceBadge, Kpi, Notice, Panel, StatusCard } from "../analytics/ui";
import { fmtDate, fmtDec, fmtInt, fmtMoney, fmtShare } from "../analytics/format";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

const STEPS: { tab: TabKey; title: string; text: string }[] = [
  { tab: "data", title: "1 · Data", text: "Sales, stock counts, products, suppliers and stores from CSV/XLSX" },
  { tab: "analytics", title: "2 · Analytics", text: "Trends, ABC classes, seasonality and promotions" },
  { tab: "forecasting", title: "3 · Forecast", text: "Seven models backtested per store × SKU" },
  { tab: "inventory", title: "4 · Inventory", text: "Safety stock, reorder points and order quantities" },
  { tab: "transfers", title: "5 · Transfers", text: "Surplus moved to stores that need it" },
];

/** The Overview tab backed by GET /api/v1/overview. */
export function LiveOverview({ onNavigate }: { onNavigate: (tab: TabKey) => void }) {
  const [reload, setReload] = useState(0);
  const [state, setState] = useState<Loaded<Overview> | null>(null);
  const key = String(reload);

  useEffect(() => {
    const controller = new AbortController();
    fetchOverview(controller.signal)
      .then((data) => setState({ key, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setState({ key, error: err instanceof Error ? err.message : "Unexpected error." });
      });
    return () => controller.abort();
  }, [key]);

  if (state === null) return <StatusCard text="Loading overview…" spinning />;
  if ("error" in state) {
    return <StatusCard text={`Could not load the overview: ${state.error}`} tone="error" actionLabel="Retry" onAction={() => setReload((n) => n + 1)} />;
  }
  const { data, forecast, inventory, transfers, watchlist } = state.data;
  const source = data.contains_real_data && data.contains_synthetic_data ? "mixed" : data.contains_real_data ? "real" : data.contains_synthetic_data ? "synthetic" : "none";
  const needAction = inventory ? inventory.status_counts.stockout + inventory.status_counts.below_reorder_point : null;
  const stepStat: Record<string, string> = {
    data: `${fmtInt(data.sales_records)} sales records`,
    analytics: data.sales_date_min && data.sales_date_max ? `${fmtDate(data.sales_date_min)} – ${fmtDate(data.sales_date_max)}` : "No sales yet",
    forecasting: forecast ? `Run #${forecast.run_id} · WAPE ${fmtShare(forecast.selected_wape)}` : "No forecast yet",
    inventory: inventory ? `${needAction} items need action` : "No plan yet",
    transfers: transfers ? `${fmtInt(transfers.units)} units suggested` : "Needs a plan",
  };

  return (
    <div className="space-y-6">
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">LIVE API</span>
          <DataSourceBadge source={source} />
        </div>
        <h2 className="font-display text-2xl text-slate-50">Retail demand &amp; inventory at a glance</h2>
        <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
          {data.stores} stores, {data.products} products and {fmtInt(data.sales_records)} daily sales records feed the forecasts,
          the replenishment plan and the transfer suggestions below.
        </p>
      </div>

      {source === "synthetic" && (
        <Notice title="SYNTHETIC DEMO DATA" tone="amber">
          <p>
            Every number here is computed by the real pipeline, but from generated sample data. Import your own sales and stock
            files in the Data Import tab to see your business.
          </p>
        </Notice>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi
          label="Forecast units / day"
          value={fmtDec(forecast?.forecast_avg_daily_units ?? null)}
          change={
            forecast?.forecast_avg_daily_units != null && forecast.history_avg_daily_units_28
              ? ((forecast.forecast_avg_daily_units - forecast.history_avg_daily_units_28) / forecast.history_avg_daily_units_28) * 100
              : null
          }
          changeLabel="vs last 28 days"
        />
        <Kpi
          label="Forecast accuracy"
          value={forecast?.selected_wape != null ? fmtShare(1 - forecast.selected_wape, 0) : "—"}
          hint={forecast ? `1 − WAPE in backtests · best single model ${forecast.best_model ?? "—"}` : "Run a forecast"}
        />
        <Kpi
          label="Items needing action"
          value={needAction === null ? "—" : fmtInt(needAction)}
          hint={inventory ? `${inventory.status_counts.stockout} out of stock of ${inventory.item_count}` : "Build a plan"}
        />
        <Kpi
          label="Recommended order"
          value={inventory ? fmtMoney(inventory.recommended_order_value) : "—"}
          hint={inventory ? `${fmtInt(inventory.recommended_order_units)} units at unit cost` : undefined}
        />
      </div>

      <Panel title="How ShelfMind works" subtitle="Each step feeds the next; select one to open it">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {STEPS.map((s) => (
            <button
              key={s.tab}
              type="button"
              onClick={() => onNavigate(s.tab)}
              className="text-left p-4 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-indigo-500/60 hover:bg-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            >
              <p className="text-xs font-bold text-indigo-300">{s.title}</p>
              <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">{s.text}</p>
              <p className="mt-2 text-xs font-semibold text-slate-200">{stepStat[s.tab]}</p>
            </button>
          ))}
        </div>
      </Panel>

      <Panel
        title="Stockout watchlist"
        subtitle={inventory ? `Out of stock or below reorder point in plan #${inventory.id} (stock as of ${inventory.snapshot_date_max ? fmtDate(inventory.snapshot_date_max) : "—"})` : "Build an inventory plan to see items at risk"}
        aside={
          <button type="button" onClick={() => onNavigate("inventory")} className="self-start text-xs font-semibold text-indigo-400 hover:text-indigo-300">
            Open Inventory Health →
          </button>
        }
      >
        {watchlist.length === 0 ? (
          <p className="text-xs text-slate-400">{inventory ? "No item is out of stock or below its reorder point." : "No plan yet."}</p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[640px] text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                  <th className="py-2 px-1 font-semibold">Store</th>
                  <th className="py-2 px-1 font-semibold">SKU</th>
                  <th className="py-2 px-1 font-semibold">Product</th>
                  <th className="py-2 px-1 font-semibold">Status</th>
                  <th className="py-2 px-1 font-semibold text-right">On hand</th>
                  <th className="py-2 px-1 font-semibold text-right">Days of cover</th>
                  <th className="py-2 px-1 font-semibold text-right">Order</th>
                </tr>
              </thead>
              <tbody>
                {watchlist.map((i) => (
                  <tr key={i.id} className="border-b border-slate-800/60">
                    <td className="py-2 px-1 font-mono text-slate-300">{i.store_code}</td>
                    <td className="py-2 px-1 font-mono text-indigo-300">{i.sku}</td>
                    <td className="py-2 px-1 text-slate-200">{i.product_name}</td>
                    <td className="py-2 px-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${i.status === "stockout" ? "bg-rose-500/15 text-rose-300" : "bg-amber-500/15 text-amber-300"}`}>
                        {i.status === "stockout" ? "Stockout" : "Below reorder point"}
                      </span>
                    </td>
                    <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtInt(i.on_hand)}</td>
                    <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtDec(i.days_of_cover, 1)}</td>
                    <td className="py-2 px-1 text-right tabular-nums font-semibold text-slate-100">{fmtInt(i.recommended_order_qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {forecast && (
        <p className="text-[11px] text-slate-500">
          Forecast run #{forecast.run_id}: {forecast.series_count} series, {forecast.horizon_days} days from{" "}
          {forecast.forecast_start ? fmtDate(forecast.forecast_start) : "—"}; 80% interval coverage in backtests{" "}
          {fmtShare(forecast.interval_coverage, 0)}.
        </p>
      )}
    </div>
  );
}
