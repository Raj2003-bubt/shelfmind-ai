"use client";

import { useEffect, useRef, useState } from "react";
import { BellIcon } from "./Icons";
import { type Overview, fetchOverview } from "../lib/operations";
import { openPlanItem } from "../lib/nav";
import { fmtDec, fmtInt } from "./analytics/format";

const URGENT: Record<string, { label: string; tone: string }> = {
  stockout: { label: "Out of stock", tone: "text-coral" },
  below_reorder_point: { label: "Below reorder point", tone: "text-lamp-soft" },
};

/** Items that need ordering today, from the latest plan's watchlist. */
export function AlertsBell() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchOverview(controller.signal)
      .then(setOverview)
      .catch(() => undefined); // the header's API status already reports connection problems
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node))
        setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const plan = overview?.inventory ?? null;
  if (!plan) return null;
  const counts = plan.status_counts;
  const urgent = (counts.stockout ?? 0) + (counts.below_reorder_point ?? 0);
  const items = (overview?.watchlist ?? []).filter((i) => i.status in URGENT);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${urgent} items need ordering now`}
        className="relative flex h-9 w-9 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 hover:text-slate-100"
      >
        <BellIcon className="h-5 w-5" />
        {urgent > 0 && (
          <span className="absolute -right-0.5 -top-0.5 min-w-[1.15rem] rounded-full bg-coral px-1 text-center font-mono text-[10px] font-semibold leading-[1.15rem] text-night">
            {urgent > 99 ? "99+" : urgent}
          </span>
        )}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Items that need ordering now"
          className="popover absolute right-0 top-11 z-50 w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl p-2 shadow-2xl shadow-black/50"
        >
          <div className="px-3 pb-2 pt-2">
            <p className="text-sm font-semibold text-slate-100">
              {urgent === 0
                ? "Nothing urgent"
                : `${fmtInt(urgent)} items need ordering now`}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {fmtInt(counts.stockout ?? 0)} out of stock ·{" "}
              {fmtInt(counts.below_reorder_point ?? 0)} below reorder point ·
              plan #{plan.id}
              {plan.data_source === "synthetic" ? " · synthetic demo data" : ""}
            </p>
          </div>
          <ul className="max-h-80 overflow-y-auto">
            {items.map((i) => (
              <li key={i.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    openPlanItem(plan.id, i.id);
                  }}
                  className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-slate-100/5"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-sm text-slate-100">
                      {i.product_name}
                    </span>
                    <span
                      className={`shrink-0 text-[11px] ${URGENT[i.status].tone}`}
                    >
                      {URGENT[i.status].label}
                    </span>
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-slate-400">
                    {i.sku} · {i.store_name} ·{" "}
                    {i.days_of_cover === null
                      ? "no cover data"
                      : `${fmtDec(i.days_of_cover, 1)} days of cover`}{" "}
                    · order {fmtInt(i.recommended_order_qty)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <a
            href="#inventory"
            onClick={() => setOpen(false)}
            className="mt-1 block rounded-xl px-3 py-2.5 text-xs font-semibold text-lamp-soft hover:bg-lamp/10"
          >
            See every item in Inventory Health
          </a>
        </div>
      )}
    </div>
  );
}
