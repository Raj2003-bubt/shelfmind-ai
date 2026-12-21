"use client";

import React, { useEffect, useState } from "react";
import type { StoreOption } from "../../lib/analytics";
import { apiGet } from "../../lib/http";
import { type InventoryPlan, listPlans } from "../../lib/inventory";
import type { Page } from "../../lib/forecast";
import { type TransferPlan, fetchTransfers, transfersCsvUrl } from "../../lib/operations";
import { DownloadIcon } from "../Icons";
import { DataSourceBadge, Kpi, Notice, Panel, SELECT_CLS, StatusCard } from "../analytics/ui";
import { fmtDate, fmtDec, fmtInt, fmtMoney, fmtShare } from "../analytics/format";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

const STATUS_LABEL: Record<string, string> = {
  stockout: "Stockout",
  below_reorder_point: "Below reorder point",
  order_due: "Order due",
  healthy: "Healthy",
  overstock: "Overstock",
  no_demand: "No demand",
};

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error.";
}

/** Stock transfers computed by the API from a saved inventory plan. */
export function LiveStockTransfers() {
  const [lists, setLists] = useState<Loaded<{ plans: Page<InventoryPlan>; stores: StoreOption[] }> | null>(null);
  const [planId, setPlanId] = useState<number | null>(null);
  const [store, setStore] = useState("");
  const [minUnits, setMinUnits] = useState(2);
  const [result, setResult] = useState<Loaded<TransferPlan> | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([listPlans(10, controller.signal), apiGet<{ items: StoreOption[] }>("/api/v1/stores", { limit: 500 }, controller.signal)])
      .then(([plans, stores]) => setLists({ key: "lists", data: { plans, stores: stores.items } }))
      .catch((err) => {
        if (!controller.signal.aborted) setLists({ key: "lists", error: errorText(err) });
      });
    return () => controller.abort();
  }, []);

  const plans = lists && "data" in lists ? lists.data.plans.items : [];
  const shownPlanId = planId ?? plans[0]?.id ?? null;
  const key = JSON.stringify({ shownPlanId, store, minUnits });
  useEffect(() => {
    if (shownPlanId === null) return;
    const controller = new AbortController();
    fetchTransfers({ plan_id: shownPlanId, min_units: minUnits, store: store || undefined }, controller.signal)
      .then((data) => setResult({ key, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setResult({ key, error: errorText(err) });
      });
    return () => controller.abort();
  }, [key, shownPlanId, store, minUnits]);

  if (lists === null) return <StatusCard text="Connecting to the transfers API…" spinning />;
  if ("error" in lists) return <StatusCard text={`Could not load plans: ${lists.error}`} tone="error" />;
  if (plans.length === 0) {
    return <StatusCard text="No inventory plan yet. Build one in the Inventory Health tab; transfers are computed from it." />;
  }

  const data = result && "data" in result ? result.data : null;
  const loading = result === null || result.key !== key;
  const error = result && "error" in result && result.key === key ? result.error : null;
  const s = data?.summary;

  return (
    <div className="space-y-6">
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                LIVE API
              </span>
              {data && <DataSourceBadge source={data.data_source} />}
            </div>
            <h2 className="font-display text-2xl text-slate-50">Stock Transfers</h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Moves surplus stock from stores above their order-up-to level to stores that are out of stock or below their
              reorder point, before any supplier order. A sending store never drops below its own order-up-to level.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Plan
              <select value={shownPlanId ?? ""} onChange={(e) => setPlanId(Number(e.target.value))} className={SELECT_CLS}>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.id} · review {p.params.review_period_days} days · stock as of {p.snapshot_date_max ? fmtDate(p.snapshot_date_max) : "—"}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Store
              <select value={store} onChange={(e) => setStore(e.target.value)} className={SELECT_CLS}>
                <option value="">All stores</option>
                {"data" in lists &&
                  lists.data.stores.map((st) => (
                    <option key={st.code} value={st.code}>
                      {st.code} — {st.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Smallest move
              <select value={minUnits} onChange={(e) => setMinUnits(Number(e.target.value))} className={SELECT_CLS}>
                {[1, 2, 5, 10].map((n) => (
                  <option key={n} value={n}>
                    {n} unit{n > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
            </label>
            {data && data.transfers.length > 0 && transfersCsvUrl({ plan_id: shownPlanId ?? undefined, min_units: minUnits, store: store || undefined }) && (
              <a
                href={transfersCsvUrl({ plan_id: shownPlanId ?? undefined, min_units: minUnits, store: store || undefined })!}
                download
                className="inline-flex items-center gap-2 rounded-lg border border-lamp/40 px-3 py-2 text-xs font-semibold text-lamp-soft hover:bg-lamp/10"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Download transfers (CSV)
              </a>
            )}
          </div>
        </div>
      </div>

      {error && <StatusCard text={`Could not compute transfers: ${error}`} tone="error" />}
      {loading && !data && <StatusCard text="Computing transfers…" spinning />}

      {data && s && (
        <div className={`space-y-6 ${loading ? "opacity-50" : ""}`}>
          {(data.data_source === "synthetic" || data.inventory_data_source === "synthetic") && (
            <Notice title="BUILT FROM SYNTHETIC DATA" tone="amber">
              <p>These transfers come from generated sample data and show how the method works. They are not real instructions.</p>
            </Notice>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi label="Transfers" value={fmtInt(s.transfers)} hint={`${fmtInt(s.units)} units · ${s.skus} SKUs`} />
            <Kpi label="Value moved" value={fmtMoney(s.value)} hint="at unit cost" />
            <Kpi
              label="Urgent items fixed"
              value={`${s.urgent_resolved} / ${s.urgent_receivers}`}
              hint={`urgent items receiving stock · ${s.stockouts_covered} stockouts covered`}
            />
            <Kpi
              label="Supplier order units"
              value={fmtInt(s.purchase_units_after)}
              hint={`was ${fmtInt(s.purchase_units_before)} before transfers`}
            />
          </div>

          {data.transfers.length === 0 ? (
            <StatusCard text="No transfer is worthwhile in this plan: stores that need stock have no neighbour with surplus above its own order-up-to level. Supplier orders cover the needs." />
          ) : (
            <>
              <Panel title="Routes" subtitle="Units moved between each pair of stores">
                <div className="flex flex-wrap gap-2">
                  {data.by_route.map((r) => (
                    <div key={`${r.from_store}-${r.to_store}`} className="px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs">
                      <span className="font-mono text-slate-200">{r.from_store}</span>
                      <span className="mx-1.5 text-indigo-400">→</span>
                      <span className="font-mono text-slate-200">{r.to_store}</span>
                      <span className="ml-2 text-slate-400 tabular-nums">
                        {fmtInt(r.units)} units · {r.transfers} SKU{r.transfers > 1 ? "s" : ""}
                      </span>
                    </div>
                  ))}
                </div>
              </Panel>

              <Panel title="Recommended transfers" subtitle="Most urgent receivers first">
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full min-w-[860px] text-xs">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                        <th className="py-2 px-1 font-semibold">SKU</th>
                        <th className="py-2 px-1 font-semibold">From</th>
                        <th className="py-2 px-1 font-semibold">To</th>
                        <th className="py-2 px-1 font-semibold text-right">Units</th>
                        <th className="py-2 px-1 font-semibold text-right">Value</th>
                        <th className="py-2 px-1 font-semibold">Receiver status</th>
                        <th className="py-2 px-1 font-semibold text-right">Days of cover</th>
                        <th className="py-2 px-1 font-semibold text-right">Still to order</th>
                        <th className="py-2 px-1 font-semibold text-right" title="Sender's stock vs its order-up-to level">Sender stock / S</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.transfers.map((t, i) => (
                        <tr key={`${t.sku}-${t.from_store}-${t.to_store}-${i}`} className="border-b border-slate-800/60">
                          <td className="py-2 px-1">
                            <span className="font-mono text-indigo-300">{t.sku}</span>
                            <span className="block text-slate-400 truncate max-w-[180px]" title={t.product_name}>{t.product_name}</span>
                          </td>
                          <td className="py-2 px-1 text-slate-300">{t.from_store} <span className="text-slate-500">{t.from_store_name}</span></td>
                          <td className="py-2 px-1 text-slate-300">{t.to_store} <span className="text-slate-500">{t.to_store_name}</span></td>
                          <td className="py-2 px-1 text-right tabular-nums font-semibold text-slate-100">{fmtInt(t.units)}</td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtMoney(t.value)}</td>
                          <td className="py-2 px-1">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${t.receiver_status === "stockout" ? "bg-rose-500/15 text-rose-300" : t.receiver_status === "below_reorder_point" ? "bg-amber-500/15 text-amber-300" : "bg-indigo-500/15 text-indigo-300"}`}>
                              {STATUS_LABEL[t.receiver_status] ?? t.receiver_status}
                            </span>
                          </td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-300">
                            {fmtDec(t.receiver_days_of_cover, 1)} → {fmtDec(t.receiver_days_of_cover_after, 1)}
                          </td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtInt(t.receiver_remaining_order)}</td>
                          <td className="py-2 px-1 text-right tabular-nums text-slate-400">
                            {fmtInt(t.donor_on_hand)} / {fmtDec(t.donor_order_up_to, 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {s.same_region_share !== null && (
                  <p className="text-[11px] text-slate-500">Same-region share of units: {fmtShare(s.same_region_share, 0)}.</p>
                )}
              </Panel>
            </>
          )}

          <Panel title="How these transfers are chosen">
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-400">
              {data.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              <li>Methodology: docs/transfer-methodology.md.</li>
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
