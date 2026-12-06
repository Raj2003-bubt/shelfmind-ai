"use client";

import React from "react";
import { fmtCompact, fmtDate, fmtDec } from "../analytics/format";

export interface ChartHistoryPoint {
  date: string;
  units: number | null;
}

export interface ChartForecastPoint {
  date: string;
  value: number;
  lower?: number | null;
  upper?: number | null;
}

interface Props {
  history: ChartHistoryPoint[];
  forecast: ChartForecastPoint[];
  intervalLabel?: string;
  ariaLabel: string;
}

const W = 720;
const H = 230;
const PAD = { top: 14, right: 12, bottom: 26, left: 44 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const step of [1, 2, 2.5, 5, 10]) if (step * mag >= v) return step * mag;
  return 10 * mag;
}

/** Runs of consecutive non-null values, so missing days are drawn as gaps. */
function runs(values: (number | null)[], offset: number): { i: number; v: number }[][] {
  const out: { i: number; v: number }[][] = [];
  let cur: { i: number; v: number }[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push({ i: i + offset, v });
  });
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Recorded daily units followed by the forecast. The forecast line starts at
 * the boundary; the shaded band is the prediction interval when available.
 */
export function ForecastChart({ history, forecast, intervalLabel, ariaLabel }: Props) {
  const n = history.length + forecast.length;
  if (n === 0) return null;
  const hasBand = forecast.some((p) => p.lower != null && p.upper != null);
  const maxVal = niceMax(
    Math.max(
      0,
      ...history.map((p) => p.units ?? 0),
      ...forecast.map((p) => (hasBand ? (p.upper ?? p.value) : p.value)),
    ),
  );
  const step = PLOT_W / Math.max(1, n - 1);
  const x = (i: number) => PAD.left + i * step;
  const y = (v: number) => PAD.top + PLOT_H - (v / maxVal) * PLOT_H;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxVal);
  const boundary = history.length - 0.5;

  const pts = (seg: { i: number; v: number }[]) => seg.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const fOffset = history.length;
  const band = hasBand
    ? [
        ...forecast.map((p, k) => `${x(fOffset + k).toFixed(1)},${y(p.upper ?? p.value).toFixed(1)}`),
        ...forecast
          .map((p, k) => `${x(fOffset + k).toFixed(1)},${y(p.lower ?? p.value).toFixed(1)}`)
          .reverse(),
      ].join(" ")
    : "";

  const all = [...history.map((p) => p.date), ...forecast.map((p) => p.date)];
  const every = Math.max(1, Math.ceil(n / 7));
  const labels = all.map((d, i) => ({ d, i })).filter(({ i }) => i % every === 0);

  return (
    <figure className="space-y-3">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-56 sm:h-64" role="img" aria-label={ariaLabel}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke="#1e293b" strokeWidth={1} />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#64748b">
              {fmtCompact(t)}
            </text>
          </g>
        ))}

        {forecast.length > 0 && history.length > 0 && (
          <g>
            <line
              x1={x(boundary)}
              x2={x(boundary)}
              y1={PAD.top}
              y2={PAD.top + PLOT_H}
              stroke="#475569"
              strokeDasharray="4 4"
            />
            <text x={x(boundary) + 4} y={PAD.top + 9} fontSize={10} fill="#94a3b8">
              forecast →
            </text>
          </g>
        )}

        {hasBand && <polygon points={band} fill="#818cf8" fillOpacity={0.18} />}

        {runs(
          history.map((p) => p.units),
          0,
        ).map((seg, k) => (
          <polyline key={`h${k}`} points={pts(seg)} fill="none" stroke="#94a3b8" strokeWidth={1.75} strokeLinejoin="round" />
        ))}
        {forecast.length > 0 && (
          <polyline
            points={pts(forecast.map((p, k) => ({ i: fOffset + k, v: p.value })))}
            fill="none"
            stroke="#6366f1"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        )}

        {/* Hover targets with native tooltips */}
        {history.map((p, i) => (
          <rect key={`th${p.date}`} x={x(i) - step / 2} y={PAD.top} width={step} height={PLOT_H} fill="transparent">
            <title>{`${fmtDate(p.date)} · recorded ${p.units === null ? "— (no record)" : `${fmtDec(p.units, 0)} units`}`}</title>
          </rect>
        ))}
        {forecast.map((p, k) => (
          <rect
            key={`tf${p.date}`}
            x={x(fOffset + k) - step / 2}
            y={PAD.top}
            width={step}
            height={PLOT_H}
            fill="transparent"
          >
            <title>
              {`${fmtDate(p.date)} · forecast ${fmtDec(p.value, 1)} units${
                p.lower != null && p.upper != null ? ` (interval ${fmtDec(p.lower, 1)}–${fmtDec(p.upper, 1)})` : ""
              }`}
            </title>
          </rect>
        ))}

        {labels.map(({ d, i }) => (
          <text key={`l${d}`} x={x(i)} y={H - 8} textAnchor="middle" fontSize={10} fill="#64748b">
            {fmtDate(d, false)}
          </text>
        ))}
      </svg>
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="flex items-center gap-2">
          <span className="w-3 h-0.5 bg-slate-400 rounded-full" />
          Recorded units (gaps = no record)
        </span>
        <span className="flex items-center gap-2">
          <span className="w-3 h-1 bg-indigo-500 rounded-full" />
          Forecast
        </span>
        {hasBand && (
          <span className="flex items-center gap-2">
            <span className="w-3 h-2 bg-indigo-400/30 rounded" />
            {intervalLabel ?? "Prediction interval"}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
