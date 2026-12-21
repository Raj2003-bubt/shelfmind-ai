"use client";

import { useEffect, useId, useState } from "react";
import {
  type PlanItem,
  type PolicyFigures,
  type WhatIf,
  type WhatIfInputs,
  fetchWhatIf,
} from "../../lib/inventory";
import { fmtDec, fmtInt, fmtMoney } from "../analytics/format";

const errorText = (err: unknown) =>
  err instanceof Error ? err.message : "Unexpected error.";

const STATUS_LABEL: Record<PolicyFigures["status"], string> = {
  stockout: "Stockout",
  below_reorder_point: "Below reorder point",
  order_due: "Order due",
  healthy: "Healthy",
  overstock: "Overstock",
  no_demand: "No demand",
  no_snapshot: "No stock data",
};

function inputsOf(item: PlanItem): WhatIfInputs {
  return {
    service_level: item.service_level,
    lead_time_days: item.lead_time_days,
    lead_time_std_days: item.lead_time_std_days,
    review_period_days: item.review_period_days,
  };
}

function Slider({
  label,
  value,
  display,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-xs text-slate-300">
          {label}
        </label>
        <output htmlFor={id} className="font-mono text-sm text-lamp-soft">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 w-full accent-[var(--lamp)]"
      />
    </div>
  );
}

function Change({
  from,
  to,
  digits = 1,
  money = false,
}: {
  from: number | null;
  to: number | null;
  digits?: number;
  money?: boolean;
}) {
  if (from === null || to === null)
    return <span className="text-slate-500">—</span>;
  const diff = to - from;
  if (Math.abs(diff) < Math.pow(10, -digits) / 2)
    return <span className="text-slate-500">no change</span>;
  const text = money
    ? fmtMoney(Math.abs(diff))
    : fmtDec(Math.abs(diff), digits);
  return (
    <span className={diff > 0 ? "text-lamp-soft" : "text-mint"}>
      {diff > 0 ? "+" : "−"}
      {text}
    </span>
  );
}

/**
 * Recalculates one recommendation with other policy inputs. The API reuses the plan's
 * forecast, forecast error and stock position, so only the chosen inputs differ.
 */
export function WhatIfPanel({
  planId,
  item,
}: {
  planId: number;
  item: PlanItem;
}) {
  const [inputs, setInputs] = useState<WhatIfInputs>(() => inputsOf(item));
  const [result, setResult] = useState<{
    key: string;
    data?: WhatIf;
    error?: string;
  } | null>(null);
  const key = JSON.stringify(inputs);
  const unchanged = key === JSON.stringify(inputsOf(item));

  useEffect(() => {
    if (unchanged) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchWhatIf(planId, item.id, JSON.parse(key), controller.signal)
        .then((data) => setResult({ key, data }))
        .catch((err) => {
          if (!controller.signal.aborted)
            setResult({ key, error: errorText(err) });
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, unchanged, planId, item.id]);

  const set = (patch: Partial<WhatIfInputs>) =>
    setInputs((prev) => ({ ...prev, ...patch }));
  const current = result && result.key === key ? result : null;
  const after = unchanged ? null : (current?.data?.what_if ?? null);
  const pending = !unchanged && !current;

  const rows: {
    label: string;
    from: number | null;
    to: number | null;
    digits?: number;
    money?: boolean;
    fmt: (n: number | null) => string;
  }[] = [
    {
      label: "Safety stock (R + L)",
      from: item.safety_stock,
      to: after?.safety_stock ?? null,
      fmt: (n) => fmtDec(n, 1),
    },
    {
      label: "Reorder point",
      from: item.reorder_point,
      to: after?.reorder_point ?? null,
      fmt: (n) => fmtDec(n, 1),
    },
    {
      label: "Order-up-to level",
      from: item.order_up_to,
      to: after?.order_up_to ?? null,
      fmt: (n) => fmtDec(n, 1),
    },
    {
      label: "Order now (units)",
      from: item.recommended_order_qty,
      to: after?.recommended_order_qty ?? null,
      digits: 0,
      fmt: fmtInt,
    },
    {
      label: "Order value",
      from: item.recommended_order_value,
      to: after ? after.recommended_order_value : null,
      money: true,
      fmt: fmtMoney,
    },
  ];

  return (
    <section
      aria-labelledby="what-if-title"
      className="rounded-2xl border border-lamp/25 bg-lamp/[0.04] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 id="what-if-title" className="font-display text-lg text-slate-50">
            What if…
          </h4>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-slate-400">
            Change the inputs to see how the buffer and the order would move.
            Same forecast, forecast error and stock as the plan; nothing is
            saved.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setInputs(inputsOf(item))}
          disabled={unchanged}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800 disabled:opacity-40"
        >
          Reset to plan
        </button>
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <Slider
          label="Service level"
          value={inputs.service_level}
          display={`${fmtDec(inputs.service_level * 100, 1)}%`}
          min={0.8}
          max={0.995}
          step={0.005}
          onChange={(v) => set({ service_level: Math.round(v * 1000) / 1000 })}
        />
        <Slider
          label="Supplier lead time"
          value={inputs.lead_time_days}
          display={`${fmtDec(inputs.lead_time_days, 1)} days`}
          min={0}
          max={45}
          step={0.5}
          onChange={(v) => set({ lead_time_days: v })}
        />
        <Slider
          label="Lead time can vary by"
          value={inputs.lead_time_std_days}
          display={`± ${fmtDec(inputs.lead_time_std_days, 1)} days`}
          min={0}
          max={15}
          step={0.5}
          onChange={(v) => set({ lead_time_std_days: v })}
        />
        <Slider
          label="Review every"
          value={inputs.review_period_days}
          display={`${inputs.review_period_days} days`}
          min={1}
          max={28}
          step={1}
          onChange={(v) => set({ review_period_days: v })}
        />
      </div>

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[28rem] text-left text-xs">
          <thead className="text-slate-500">
            <tr>
              <th scope="col" className="py-2 font-medium">
                Figure
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                In the plan
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                What if
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Change
              </th>
            </tr>
          </thead>
          <tbody
            className={`font-mono transition-opacity ${pending ? "opacity-50" : ""}`}
          >
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-slate-800">
                <th
                  scope="row"
                  className="py-2 font-sans font-normal text-slate-300"
                >
                  {r.label}
                </th>
                <td className="py-2 text-right text-slate-300">
                  {r.fmt(r.from)}
                </td>
                <td className="py-2 text-right text-slate-100">
                  {unchanged ? "—" : after ? r.fmt(r.to) : "…"}
                </td>
                <td className="py-2 text-right">
                  {after ? (
                    <Change
                      from={r.from}
                      to={r.to}
                      digits={r.digits}
                      money={r.money}
                    />
                  ) : (
                    ""
                  )}
                </td>
              </tr>
            ))}
            <tr className="border-t border-slate-800">
              <th
                scope="row"
                className="py-2 font-sans font-normal text-slate-300"
              >
                Status
              </th>
              <td className="py-2 text-right font-sans text-slate-300">
                {STATUS_LABEL[item.status]}
              </td>
              <td className="py-2 text-right font-sans text-slate-100">
                {after ? STATUS_LABEL[after.status] : unchanged ? "—" : "…"}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {current?.error && (
        <p className="mt-3 text-xs text-rose-300" role="alert">
          Could not recalculate: {current.error}
        </p>
      )}
    </section>
  );
}
