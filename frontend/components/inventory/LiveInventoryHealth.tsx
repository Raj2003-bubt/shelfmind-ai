"use client";

import React, { useEffect, useRef, useState } from "react";
import { DownloadIcon, InventoryIcon, RefreshIcon } from "../Icons";
import type { DataSource, StoreOption } from "../../lib/analytics";
import { type ForecastRun, type Page, listRuns } from "../../lib/forecast";
import { actionError, apiGet } from "../../lib/http";
import {
  type GroupSummary,
  type InventoryPlan,
  type InventoryPlanDetail,
  type ItemSort,
  type ItemStatus,
  type PlanItem,
  STATUS_ORDER,
  createPlan,
  fetchItem,
  fetchPlan,
  listItems,
  listPlans,
  ordersCsvUrl,
} from "../../lib/inventory";
import { WhatIfPanel } from "./WhatIfPanel";
import { clearHashParams, hashParams } from "../../lib/nav";
import { toast } from "../../lib/toast";
import { DataSourceBadge, Kpi, Notice, Panel, SELECT_CLS, Segmented, StatusCard } from "../analytics/ui";
import { fmtDate, fmtDec, fmtInt, fmtMoney, fmtShare } from "../analytics/format";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

const PAGE_SIZE = 20;
const REVIEW_PERIODS = [7, 14] as const;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error.";
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return `${fmtDate(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Status and flag vocabulary                                          */
/* ------------------------------------------------------------------ */

const STATUS: Record<ItemStatus, { label: string; bar: string; chip: string; help: string }> = {
  stockout: {
    label: "Stockout",
    bar: "bg-rose-500",
    chip: "bg-rose-500/15 text-rose-300",
    help: "Nothing on hand now",
  },
  below_reorder_point: {
    label: "Below reorder point",
    bar: "bg-amber-500",
    chip: "bg-amber-500/15 text-amber-300",
    help: "Stock + on order below the reorder point: order now",
  },
  order_due: {
    label: "Order due",
    bar: "bg-indigo-500",
    chip: "bg-indigo-500/15 text-indigo-300",
    help: "Top up to the order-up-to level at this review",
  },
  healthy: {
    label: "Healthy",
    bar: "bg-emerald-500",
    chip: "bg-emerald-500/15 text-emerald-300",
    help: "At or above the order-up-to level",
  },
  overstock: {
    label: "Overstock",
    bar: "bg-sky-500",
    chip: "bg-sky-500/15 text-sky-300",
    help: "More than the excess threshold above the order-up-to level",
  },
  no_demand: {
    label: "No demand",
    bar: "bg-slate-500",
    chip: "bg-slate-700/60 text-slate-300",
    help: "No sales expected; stock is idle",
  },
  no_snapshot: {
    label: "No stock data",
    bar: "bg-slate-700",
    chip: "bg-slate-800 text-slate-400",
    help: "No inventory snapshot on or before the plan date",
  },
};

const FLAGS: Record<string, string> = {
  on_hand_estimated: "On hand estimated: snapshot minus sales recorded since (deliveries since then are unknown).",
  stale_snapshot: "Inventory snapshot is more than 7 days old.",
  lead_time_assumed: "Product has no supplier lead time; the default lead time was used.",
  lead_time_variability_unknown: "Lead-time variability unknown; no buffer for late deliveries.",
  error_std_assumed: "No backtest error for this forecast; Poisson variability (√demand) assumed.",
  forecast_not_backtested: "Too little history to backtest the forecast; its accuracy is unknown.",
  intermittent_demand: "Sparse sales (many zero days); the safety stock formula is a rough approximation.",
  zero_forecast_replaced_by_recent_sales:
    "The selected model forecast zero although the item sold recently; the recent sales rate was used instead.",
  beyond_forecast_horizon: "Lead time plus review period is longer than the forecast; the last week's average was extended.",
  unit_cost_missing: "No unit cost; money values are not available.",
};

type StatusFilter = "action" | "order_due" | "excess" | "all";

const STATUS_FILTERS: Record<StatusFilter, ItemStatus[] | undefined> = {
  action: ["stockout", "below_reorder_point"],
  order_due: ["order_due"],
  excess: ["overstock", "no_demand"],
  all: undefined,
};

function StatusChip({ status }: { status: ItemStatus }) {
  const s = STATUS[status];
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${s.chip}`} title={s.help}>
      {s.label}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

function SourceNotice({ plan }: { plan: InventoryPlan }) {
  const sources: DataSource[] = [plan.data_source, plan.inventory_data_source];
  if (sources.includes("mixed") || (sources.includes("real") && sources.includes("synthetic"))) {
    return (
      <Notice title="MIXED DATA" tone="rose">
        <p>
          Sales history ({plan.data_source}) and inventory snapshots ({plan.inventory_data_source}) do not come from the
          same kind of source. Remove synthetic rows before relying on these recommendations.
        </p>
      </Notice>
    );
  }
  if (sources.includes("synthetic")) {
    return (
      <Notice title="BUILT FROM SYNTHETIC DATA" tone="amber">
        <p>
          The calculations are real, but the sales history and stock levels behind them are generated sample data.
          These recommendations show how the method works; they are not ordering advice.
        </p>
      </Notice>
    );
  }
  return null;
}

function CompositionBar({ counts, total }: { counts: Record<ItemStatus, number>; total: number }) {
  const present = STATUS_ORDER.filter((s) => counts[s] > 0);
  return (
    <div className="space-y-3">
      <div
        className="h-5 w-full rounded-xl bg-slate-950 overflow-hidden flex p-0.5 gap-0.5 border border-slate-800"
        role="img"
        aria-label={present.map((s) => `${STATUS[s].label}: ${counts[s]}`).join(", ")}
      >
        {present.map((s) => (
          <div
            key={s}
            style={{ width: `${(counts[s] / Math.max(total, 1)) * 100}%` }}
            title={`${STATUS[s].label}: ${counts[s]} items`}
            className={`h-full rounded-md ${STATUS[s].bar} opacity-80`}
          />
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-xs">
        {STATUS_ORDER.map((s) => (
          <div key={s} className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80" title={STATUS[s].help}>
            <div className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${STATUS[s].bar}`} />
              <span className="font-semibold text-slate-300 truncate">{STATUS[s].label}</span>
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-base font-bold text-slate-100 tabular-nums">{counts[s]}</span>
              <span className="text-[11px] text-slate-500 tabular-nums">{fmtShare(counts[s] / Math.max(total, 1), 0)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function GroupTable({ rows, label, serviceLevels }: { rows: GroupSummary[]; label: string; serviceLevels?: Record<string, number> }) {
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full min-w-[640px] text-xs">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
            <th className="py-2 px-1 font-semibold">{label}</th>
            <th className="py-2 px-1 font-semibold text-right">Items</th>
            <th className="py-2 px-1 font-semibold text-right">Stockout</th>
            <th className="py-2 px-1 font-semibold text-right">Below ROP</th>
            <th className="py-2 px-1 font-semibold text-right">Order due</th>
            <th className="py-2 px-1 font-semibold text-right">Overstock</th>
            <th className="py-2 px-1 font-semibold text-right">Order units</th>
            <th className="py-2 px-1 font-semibold text-right">Order value</th>
            <th className="py-2 px-1 font-semibold text-right">Stock value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.key} className="border-b border-slate-800/60">
              <td className="py-2 px-1 text-slate-200">
                <span className="font-mono text-slate-300">{g.key}</span>
                {g.name !== g.key && <span className="ml-2 text-slate-400">{g.name}</span>}
                {serviceLevels?.[g.key] !== undefined && (
                  <span className="ml-2 text-[11px] text-slate-500">service level {fmtShare(serviceLevels[g.key], 0)}</span>
                )}
              </td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">{g.items}</td>
              <td className={`py-2 px-1 text-right tabular-nums ${g.status_counts.stockout ? "text-rose-300 font-semibold" : "text-slate-500"}`}>
                {g.status_counts.stockout}
              </td>
              <td className={`py-2 px-1 text-right tabular-nums ${g.status_counts.below_reorder_point ? "text-amber-300 font-semibold" : "text-slate-500"}`}>
                {g.status_counts.below_reorder_point}
              </td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">{g.status_counts.order_due}</td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">{g.status_counts.overstock}</td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtInt(g.recommended_order_units)}</td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtMoney(g.recommended_order_value)}</td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-400">{fmtMoney(g.inventory_value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Row({ label, value, note }: { label: React.ReactNode; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 border-b border-slate-800/60 last:border-0">
      <span className="text-slate-400">{label}</span>
      <span className="text-right">
        <span className="font-mono tabular-nums text-slate-100">{value}</span>
        {note && <span className="block text-[11px] text-slate-500">{note}</span>}
      </span>
    </div>
  );
}

/** One recommendation with the calculation written out using its own numbers. */
function ItemDetailView({ planId, item, onClose }: { planId: number; item: PlanItem; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  }, [item.id]);
  const L = item.lead_time_days;
  const P = L + item.review_period_days;
  const sigmaTerm = (days: number) =>
    `${fmtDec(item.z, 3)} × √(${fmtDec(days, 1)} × ${fmtDec(item.error_std, 2)}² + ${fmtDec(item.avg_daily_forecast, 2)}² × ${fmtDec(item.lead_time_std_days, 1)}²)`;
  return (
    <div ref={ref} className="scroll-mt-24">
    <Panel
      title={`${item.sku} · ${item.product_name} — ${item.store_code} ${item.store_name}`}
      subtitle={`Class ${item.abc_class} · target service level ${fmtShare(item.service_level, 0)} · supplier ${
        item.supplier_code ?? "none"
      }`}
      aside={
        <div className="flex items-center gap-2 self-start">
          <StatusChip status={item.status} />
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      }
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Inputs</h4>
          <Row label="Forecast demand d" value={`${fmtDec(item.avg_daily_forecast, 2)} / day`} note={`average over the next ${fmtDec(P, 1)} days`} />
          <Row label="Forecast error σ" value={`${fmtDec(item.error_std, 2)} / day`} note="backtest RMSE of the model used" />
          <Row label="Lead time L" value={`${fmtDec(L, 1)} ± ${fmtDec(item.lead_time_std_days, 1)} days`} />
          <Row label="Review period R" value={`${item.review_period_days} days`} />
          <Row label="z (service level)" value={fmtDec(item.z, 3)} note={fmtShare(item.service_level, 0)} />
          <Row
            label="On hand"
            value={item.on_hand === null ? "unknown" : fmtInt(item.on_hand)}
            note={
              item.snapshot_date
                ? `snapshot ${fmtInt(item.snapshot_on_hand)} on ${fmtDate(item.snapshot_date)}${
                    item.sales_since_snapshot ? ` − ${fmtInt(item.sales_since_snapshot)} sold since` : ""
                  }`
                : undefined
            }
          />
          <Row label="On order" value={fmtInt(item.on_order)} />
          <Row label="Unit cost" value={fmtMoney(item.unit_cost)} />
        </div>
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">Calculation</h4>
          <Row
            label="Safety stock over L"
            value={fmtDec(item.safety_stock_lead_time, 1)}
            note={sigmaTerm(L)}
          />
          <Row
            label={<>Reorder point s = D(L) + SS(L)</>}
            value={fmtDec(item.reorder_point, 1)}
            note={`${fmtDec(item.demand_lead_time, 1)} + ${fmtDec(item.safety_stock_lead_time, 1)}`}
          />
          <Row label="Safety stock over R + L" value={fmtDec(item.safety_stock, 1)} note={sigmaTerm(P)} />
          <Row
            label="Order-up-to S = D(R+L) + SS(R+L)"
            value={fmtDec(item.order_up_to, 1)}
            note={`${fmtDec(item.demand_protection, 1)} + ${fmtDec(item.safety_stock, 1)}`}
          />
          <Row
            label="Inventory position IP"
            value={item.inventory_position === null ? "—" : fmtInt(item.inventory_position)}
            note="on hand + on order"
          />
          <Row
            label="Recommended order"
            value={`${fmtInt(item.recommended_order_qty)} units`}
            note={
              item.recommended_order_qty > 0
                ? `⌈S − IP⌉ · value ${fmtMoney(item.recommended_order_value)}`
                : item.status === "no_demand"
                  ? "no demand expected"
                  : item.status === "no_snapshot"
                    ? "no stock data"
                    : "IP is at or above S"
            }
          />
          <Row label="Days of cover" value={item.days_of_cover === null ? "> 365" : fmtDec(item.days_of_cover, 1)} note="on hand vs forecast" />
          <Row label="Excess above S" value={fmtDec(item.excess_units, 1)} note={`value ${fmtMoney(item.excess_value)}`} />
        </div>
      </div>
      {item.status !== "no_snapshot" && <WhatIfPanel key={item.id} planId={planId} item={item} />}
      {item.flags.length > 0 && (
        <div className="space-y-1">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Assumptions for this item</h4>
          <ul className="list-disc pl-5 space-y-1 text-xs text-amber-200/90">
            {item.flags.map((f) => (
              <li key={f}>{FLAGS[f] ?? f}</li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Container                                                           */
/* ------------------------------------------------------------------ */

/** Inventory health backed by the ShelfMind API (only rendered when a backend is configured). */
export function LiveInventoryHealth() {
  // Plans, forecast runs and stores
  const [listReload, setListReload] = useState(0);
  const [lists, setLists] = useState<
    Loaded<{ plans: Page<InventoryPlan>; runs: Page<ForecastRun>; stores: StoreOption[] }> | null
  >(null);
  // A link such as #inventory?plan=3&item=264 (from alerts or search) opens that item.
  const [chosenPlanId, setChosenPlanId] = useState<number | null>(() => Number(hashParams().get("plan")) || null);

  // New plan
  const [chosenRunId, setChosenRunId] = useState<number | null>(null);
  const [review, setReview] = useState<number>(7);
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  // Selected plan
  const [planReload, setPlanReload] = useState(0);
  const [planData, setPlanData] = useState<Loaded<InventoryPlanDetail> | null>(null);

  // Items
  const [filter, setFilter] = useState<StatusFilter>("action");
  const [store, setStore] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<ItemSort>("urgency");
  const [offset, setOffset] = useState(0);
  const [itemsPage, setItemsPage] = useState<Loaded<Page<PlanItem>> | null>(null);

  // Item detail
  const [itemId, setItemId] = useState<number | null>(() => Number(hashParams().get("item")) || null);
  useEffect(() => {
    const onHash = () => {
      const p = hashParams();
      const plan = Number(p.get("plan")) || null;
      const item = Number(p.get("item")) || null;
      if (plan !== null) setChosenPlanId(plan);
      if (item !== null) setItemId(item);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [detail, setDetail] = useState<Loaded<PlanItem> | null>(null);

  const listKey = String(listReload);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listPlans(10, controller.signal),
      listRuns(10, controller.signal),
      apiGet<{ items: StoreOption[] }>("/api/v1/stores", { limit: 500 }, controller.signal),
    ])
      .then(([plans, runs, stores]) => setLists({ key: listKey, data: { plans, runs, stores: stores.items } }))
      .catch((err) => {
        if (!controller.signal.aborted) setLists({ key: listKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [listKey]);

  // Keep showing the previous lists while they reload (e.g. after building a plan).
  const list = lists && "data" in lists ? lists.data : null;
  const planId = chosenPlanId ?? list?.plans.items[0]?.id ?? null;
  const runId = chosenRunId ?? list?.runs.items[0]?.id ?? null;

  const planKey = `${planId}:${planReload}`;
  useEffect(() => {
    if (planId === null) return;
    const controller = new AbortController();
    fetchPlan(planId, controller.signal)
      .then((data) => setPlanData({ key: planKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setPlanData({ key: planKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [planKey, planId]);

  const itemsKey = JSON.stringify({ planId, filter, store, search, sort, offset, planReload });
  useEffect(() => {
    if (planId === null) return;
    const controller = new AbortController();
    listItems(
      planId,
      {
        status: STATUS_FILTERS[filter],
        store: store || undefined,
        search: search || undefined,
        sort,
        limit: PAGE_SIZE,
        offset,
      },
      controller.signal,
    )
      .then((data) => setItemsPage({ key: itemsKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setItemsPage({ key: itemsKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [itemsKey, planId, filter, store, search, sort, offset]);

  const detailKey = `${planId}:${itemId}`;
  useEffect(() => {
    if (planId === null || itemId === null) return;
    const controller = new AbortController();
    fetchItem(planId, itemId, controller.signal)
      .then((data) => setDetail({ key: detailKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setDetail({ key: detailKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [detailKey, planId, itemId]);

  function selectPlan(id: number) {
    setChosenPlanId(id);
    setItemId(null);
    setOffset(0);
  }

  function buildPlan() {
    if (runId === null) return;
    setBuilding(true);
    setBuildError(null);
    createPlan({ forecast_run_id: runId, review_period_days: review })
      .then((plan) => {
        setBuilding(false);
        const urgent = plan.status_counts.stockout + plan.status_counts.below_reorder_point;
        toast(
          `Plan #${plan.id} built`,
          `${fmtInt(plan.item_count)} store × product pairs checked · ${fmtInt(urgent)} need ordering now · ${fmtInt(plan.recommended_order_units)} units to order in total.`,
        );
        selectPlan(plan.id);
        setListReload((n) => n + 1);
      })
      .catch((err) => {
        setBuilding(false);
        setBuildError(actionError(err));
      });
  }

  /* --- early states --- */
  if (lists === null || (list === null && lists.key !== listKey)) {
    return <StatusCard text="Connecting to the inventory API…" spinning />;
  }
  if ("error" in lists && lists.key === listKey) {
    return (
      <StatusCard
        text={`Could not load inventory plans: ${lists.error}`}
        tone="error"
        actionLabel="Retry"
        onAction={() => setListReload((n) => n + 1)}
      />
    );
  }

  const plans = list!.plans.items;
  const runs = list!.runs.items;
  const loadingPlan = planId !== null && (planData === null || planData.key !== planKey);
  const shown = planData && "data" in planData && planData.key === planKey ? planData.data : null;
  const planLoadError = planData && "error" in planData && planData.key === planKey ? planData.error : null;
  const itemsLoading = itemsPage === null || itemsPage.key !== itemsKey;
  const itemsData = itemsPage && "data" in itemsPage ? itemsPage.data : null;
  const itemsError = !itemsLoading && itemsPage && "error" in itemsPage ? itemsPage.error : null;
  const detailData = detail && detail.key === detailKey && "data" in detail ? detail.data : null;
  const detailError = detail && detail.key === detailKey && "error" in detail ? detail.error : null;

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-xs text-slate-400">
        Forecast
        <select
          value={runId ?? ""}
          onChange={(e) => setChosenRunId(Number(e.target.value))}
          disabled={building || runs.length === 0}
          className={SELECT_CLS}
        >
          {runs.length === 0 && <option value="">No forecast runs</option>}
          {runs.map((r) => (
            <option key={r.id} value={r.id}>
              Run #{r.id} · {r.horizon_days} days from {r.forecast_start ? fmtDate(r.forecast_start) : "?"}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-400">
        Review every
        <select value={review} onChange={(e) => setReview(Number(e.target.value))} disabled={building} className={SELECT_CLS}>
          {REVIEW_PERIODS.map((r) => (
            <option key={r} value={r}>
              {r} days
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={buildPlan}
        disabled={building || runId === null}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-60"
      >
        {building ? <RefreshIcon className="w-3.5 h-3.5 animate-spin" /> : <InventoryIcon className="w-3.5 h-3.5" />}
        {building ? "Building plan…" : "Build new plan"}
      </button>
    </div>
  );

  const needsAction = shown ? shown.status_counts.stockout + shown.status_counts.below_reorder_point : 0;
  const levels = shown?.params.service_levels;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                LIVE API
              </span>
              {shown && <DataSourceBadge source={shown.data_source} />}
              {shown && shown.inventory_data_source !== shown.data_source && (
                <DataSourceBadge source={shown.inventory_data_source} />
              )}
            </div>
            <h2 className="font-display text-2xl text-slate-50">Inventory Health &amp; Replenishment</h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Safety stock, reorder point and order-up-to level per store × SKU, from the forecast, its measured
              backtest error, supplier lead times and the latest stock count.
            </p>
          </div>
          {controls}
        </div>
        {buildError && <p className="text-xs text-rose-300" role="alert">Could not build the plan: {buildError}</p>}
        {plans.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            Showing plan
            <select value={planId ?? ""} onChange={(e) => selectPlan(Number(e.target.value))} className={SELECT_CLS}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} · forecast run #{p.forecast_run_id} · review {p.params.review_period_days} days · stock as of{" "}
                  {p.snapshot_date_max ? fmtDate(p.snapshot_date_max) : "—"} · {fmtDateTime(p.created_at)}
                </option>
              ))}
            </select>
          </label>
        )}
        {planId !== null && ordersCsvUrl(planId) && (shown?.recommended_order_units ?? 0) > 0 && (
          <a
            href={ordersCsvUrl(planId)!}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-lamp/40 px-3 py-2 text-xs font-semibold text-lamp-soft hover:bg-lamp/10"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Download order list (CSV)
          </a>
        )}
      </div>

      {runs.length === 0 && (
        <StatusCard text="No completed forecast yet. Run one in the Demand Forecasting tab, then build a plan here." />
      )}
      {runs.length > 0 && plans.length === 0 && (
        <StatusCard text="No inventory plan yet. Choose a forecast run and select “Build new plan”." />
      )}

      {planLoadError && (
        <StatusCard
          text={`Could not load plan: ${planLoadError}`}
          tone="error"
          actionLabel="Retry"
          onAction={() => setPlanReload((n) => n + 1)}
        />
      )}
      {loadingPlan && !shown && <StatusCard text="Loading plan…" spinning />}

      {shown && (
        <div className={`space-y-6 transition-opacity ${loadingPlan ? "opacity-50" : ""}`}>
          <SourceNotice plan={shown} />
          {shown.message && <Notice title="NOTE" tone="amber"><p>{shown.message}</p></Notice>}

          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi
              label="Need action now"
              value={fmtInt(needsAction)}
              hint={`${shown.status_counts.stockout} out of stock · ${shown.status_counts.below_reorder_point} below reorder point`}
            />
            <Kpi
              label="Recommended order"
              value={`${fmtInt(shown.recommended_order_units)} units`}
              hint={`value ${fmtMoney(shown.recommended_order_value)} at unit cost`}
            />
            <Kpi
              label="Stock on hand value"
              value={fmtMoney(shown.inventory_value)}
              hint={`${shown.item_count} store × SKU items`}
            />
            <Kpi
              label="Stock above order-up-to"
              value={fmtMoney(shown.excess_value)}
              hint={`${shown.status_counts.overstock} items over ${shown.params.excess_days} days of excess`}
            />
          </div>

          <Panel
            title="Stock health"
            subtitle={`Stock as of ${shown.snapshot_date_max ? fmtDate(shown.snapshot_date_max) : "—"} · forecast run #${
              shown.forecast_run_id
            } (history to ${fmtDate(shown.as_of)}) · review every ${shown.params.review_period_days} days`}
          >
            <CompositionBar counts={shown.status_counts} total={shown.item_count} />
          </Panel>

          <div className="grid grid-cols-1 2xl:grid-cols-2 gap-6">
            <Panel title="By store">
              <GroupTable rows={shown.by_store} label="Store" />
            </Panel>
            <Panel
              title="By ABC class"
              subtitle={`Class from product revenue over the last ${shown.params.abc_window_days} days; higher classes get a higher service level`}
            >
              <GroupTable
                rows={shown.by_abc}
                label="Class"
                serviceLevels={levels ? { A: levels.A, B: levels.B, C: levels.C } : undefined}
              />
            </Panel>
          </div>

          {/* Items */}
          <Panel title="Recommendations by store and SKU" subtitle="Select a row to see the calculation with its own numbers">
            <div className="flex flex-wrap items-center gap-3">
              <Segmented
                label="Show"
                value={filter}
                onChange={(v) => {
                  setFilter(v);
                  setOffset(0);
                }}
                options={[
                  { value: "action" as StatusFilter, label: `Act now (${needsAction})` },
                  { value: "order_due" as StatusFilter, label: `Order due (${shown.status_counts.order_due})` },
                  {
                    value: "excess" as StatusFilter,
                    label: `Excess (${shown.status_counts.overstock + shown.status_counts.no_demand})`,
                  },
                  { value: "all" as StatusFilter, label: `All (${shown.item_count})` },
                ]}
              />
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Store
                <select
                  value={store}
                  onChange={(e) => {
                    setStore(e.target.value);
                    setOffset(0);
                  }}
                  className={SELECT_CLS}
                >
                  <option value="">All stores</option>
                  {list!.stores.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearch(searchInput.trim());
                  setOffset(0);
                }}
              >
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="SKU or product"
                  aria-label="Search SKU or product"
                  className={`${SELECT_CLS} w-44`}
                />
                <button type="submit" className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800">
                  Search
                </button>
              </form>
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Sort
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as ItemSort);
                    setOffset(0);
                  }}
                  className={SELECT_CLS}
                >
                  <option value="urgency">Most urgent</option>
                  <option value="order_value">Order value</option>
                  <option value="excess_value">Excess value</option>
                  <option value="days_of_cover">Fewest days of cover</option>
                  <option value="sku">SKU</option>
                </select>
              </label>
            </div>

            {itemsError && <p className="text-xs text-rose-300">Could not load items: {itemsError}</p>}
            {itemsData && (
              <div className={`space-y-3 ${itemsLoading ? "opacity-50" : ""}`}>
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full min-w-[920px] text-xs">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                        <th className="py-2 px-1 font-semibold">Status</th>
                        <th className="py-2 px-1 font-semibold">Store</th>
                        <th className="py-2 px-1 font-semibold">SKU</th>
                        <th className="py-2 px-1 font-semibold">Product</th>
                        <th className="py-2 px-1 font-semibold text-center">ABC</th>
                        <th className="py-2 px-1 font-semibold text-right">On hand</th>
                        <th className="py-2 px-1 font-semibold text-right">On order</th>
                        <th className="py-2 px-1 font-semibold text-right" title="Days until forecast demand uses up the stock on hand">
                          Days cover
                        </th>
                        <th className="py-2 px-1 font-semibold text-right" title="Reorder point s">ROP</th>
                        <th className="py-2 px-1 font-semibold text-right" title="Order-up-to level S">Up to</th>
                        <th className="py-2 px-1 font-semibold text-right">Order</th>
                        <th className="py-2 px-1 font-semibold text-right">Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {itemsData.items.map((i) => (
                        <tr
                          key={i.id}
                          onClick={() => setItemId(i.id)}
                          className={`border-b border-slate-800/60 cursor-pointer hover:bg-slate-800/40 ${
                            itemId === i.id ? "bg-indigo-500/10" : ""
                          }`}
                        >
                          <td className="py-2 px-1">
                            <StatusChip status={i.status} />
                          </td>
                          <td className="py-2 px-1 font-mono text-slate-300">{i.store_code}</td>
                          <td className="py-2 px-1">
                            <button
                              type="button"
                              onClick={() => setItemId(i.id)}
                              className="font-mono text-indigo-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                            >
                              {i.sku}
                            </button>
                          </td>
                          <td className="py-2 px-1 text-slate-200">
                            <span className="block truncate max-w-[180px]" title={i.product_name}>
                              {i.product_name}
                            </span>
                            {i.flags.length > 0 && (
                              <span className="text-[10px] text-amber-300/80" title={i.flags.map((f) => FLAGS[f] ?? f).join("\n")}>
                                {i.flags.length} assumption{i.flags.length > 1 ? "s" : ""}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-1 text-center font-mono text-slate-300">{i.abc_class}</td>
                          <td className={`py-2 px-1 text-right tabular-nums ${i.on_hand === 0 ? "text-rose-300 font-semibold" : "text-slate-200"}`}>
                            {i.on_hand === null ? "—" : fmtInt(i.on_hand)}
                          </td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-400">{fmtInt(i.on_order)}</td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-300">
                            {i.on_hand === null ? "—" : i.days_of_cover === null ? "> 365" : fmtDec(i.days_of_cover, 1)}
                          </td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-400">{fmtDec(i.reorder_point, 0)}</td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-400">{fmtDec(i.order_up_to, 0)}</td>
                          <td className={`py-2 px-1 text-right tabular-nums ${i.recommended_order_qty > 0 ? "text-slate-100 font-semibold" : "text-slate-500"}`}>
                            {fmtInt(i.recommended_order_qty)}
                          </td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-300">
                            {i.recommended_order_qty > 0 ? fmtMoney(i.recommended_order_value) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {itemsData.total === 0
                      ? "No items match."
                      : `${offset + 1}–${Math.min(offset + PAGE_SIZE, itemsData.total)} of ${itemsData.total} items`}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={offset === 0}
                      onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={offset + PAGE_SIZE >= itemsData.total}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Panel>

          {itemId !== null && detailError && <StatusCard text={`Could not load item: ${detailError}`} tone="error" />}
          {itemId !== null && !detailData && !detailError && <StatusCard text="Loading item…" spinning />}
          {itemId !== null && planId !== null && detailData && (
            <ItemDetailView
              planId={planId}
              item={detailData}
              onClose={() => {
                setItemId(null);
                clearHashParams();
              }}
            />
          )}

          <Panel title="How to read this plan">
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-400">
              {shown.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              <li>Methodology and formulas: docs/inventory-methodology.md.</li>
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
