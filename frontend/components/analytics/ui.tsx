"use client";

/** Building blocks shared by the live analytics and forecasting views. */
import React from "react";
import { AlertTriangleIcon, RefreshIcon } from "../Icons";
import type { DataSource } from "../../lib/analytics";
import { fmtPctChange } from "./format";

export function DataSourceBadge({ source }: { source: DataSource }) {
  const styles: Record<DataSource, [string, string]> = {
    synthetic: [
      "SYNTHETIC DATA",
      "bg-amber-500/15 text-amber-300 border-amber-500/40",
    ],
    mixed: [
      "MIXED: REAL + SYNTHETIC",
      "bg-rose-500/15 text-rose-300 border-rose-500/40",
    ],
    real: [
      "IMPORTED DATA",
      "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
    ],
    none: [
      "NO DATA IN PERIOD",
      "bg-slate-700/40 text-slate-300 border-slate-600",
    ],
  };
  const [label, cls] = styles[source];
  return (
    <span
      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${cls}`}
    >
      {label}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  children,
  aside,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-100">{title}</h3>
          {subtitle && (
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          )}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Kpi({
  label,
  value,
  change,
  changeLabel = "vs previous period",
  hint,
}: {
  label: string;
  value: string;
  change?: number | null;
  changeLabel?: string;
  hint?: string;
}) {
  const changeCls =
    change === null || change === undefined
      ? "text-slate-500"
      : change > 0
        ? "text-emerald-400"
        : change < 0
          ? "text-rose-400"
          : "text-slate-400";
  return (
    <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
      </p>
      <p className="mt-1 text-xl font-bold text-slate-100 tabular-nums">
        {value}
      </p>
      {change !== undefined && (
        <p className={`text-xs font-semibold tabular-nums ${changeCls}`}>
          {fmtPctChange(change)}{" "}
          <span className="font-normal text-slate-500">{changeLabel}</span>
        </p>
      )}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export function Segmented<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800"
    >
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
            value === o.value
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const SELECT_CLS =
  "bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500";

export function StatusCard({
  text,
  spinning,
  actionLabel,
  onAction,
  tone = "neutral",
}: {
  text: string;
  spinning?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  tone?: "neutral" | "error";
}) {
  return (
    <div className="space-y-4">
      <div
        role={tone === "error" ? "alert" : "status"}
        className={`p-6 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm ${
          tone === "error"
            ? "bg-rose-500/10 border-rose-500/30 text-rose-200"
            : "bg-slate-900/80 border-slate-800 text-slate-300"
        }`}
      >
        <span className="flex items-center gap-2">
          {spinning && (
            <RefreshIcon className="w-4 h-4 animate-spin text-slate-400" />
          )}
          {tone === "error" && (
            <AlertTriangleIcon className="w-4 h-4 text-rose-400" />
          )}
          {text}
        </span>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="px-3 py-1.5 rounded-lg border border-slate-600 text-xs text-slate-200 hover:bg-slate-800"
          >
            {actionLabel}
          </button>
        )}
      </div>
      {spinning && tone === "neutral" && (
        <div aria-hidden="true" className="grid gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24" />
          ))}
          <div className="skeleton h-64 sm:col-span-4" />
        </div>
      )}
    </div>
  );
}

/** A highlighted note (warning or caution) with a title. */
export function Notice({
  title,
  tone,
  children,
}: {
  title: string;
  tone: "amber" | "rose";
  children: React.ReactNode;
}) {
  const cls =
    tone === "amber"
      ? [
          "bg-amber-500/10 border-amber-500/40 text-amber-200",
          "text-amber-400",
          "text-amber-300",
        ]
      : [
          "bg-rose-500/10 border-rose-500/40 text-rose-200",
          "text-rose-400",
          "text-rose-300",
        ];
  return (
    <div
      role="note"
      className={`flex items-start gap-3 p-4 rounded-xl border ${cls[0]}`}
    >
      <AlertTriangleIcon className={`w-5 h-5 flex-shrink-0 mt-0.5 ${cls[1]}`} />
      <div className="text-xs leading-relaxed">
        <p className={`font-bold tracking-wide ${cls[2]}`}>{title}</p>
        {children}
      </div>
    </div>
  );
}
