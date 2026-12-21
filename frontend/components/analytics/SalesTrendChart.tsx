"use client";

import React from "react";
import type { Granularity, TimeseriesPoint } from "../../lib/analytics";
import { fmtCompact, fmtDate, fmtInt, fmtMonth, fmtDec } from "./format";

const W = 720;
const H = 220;
const PAD = { top: 12, right: 12, bottom: 26, left: 44 };
const PLOT_W = W - PAD.left - PAD.right;
const PLOT_H = H - PAD.top - PAD.bottom;

interface Props {
  points: TimeseriesPoint[];
  granularity: Granularity;
  maWindow: number;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  for (const step of [1, 2, 2.5, 5, 10]) {
    if (step * mag >= v) return step * mag;
  }
  return 10 * mag;
}

function bucketLabel(p: TimeseriesPoint, granularity: Granularity): string {
  if (granularity === "month") return fmtMonth(p.period_start);
  if (granularity === "week") return `Week of ${fmtDate(p.period_start)}`;
  return fmtDate(p.period_start);
}

function axisLabel(p: TimeseriesPoint, granularity: Granularity): string {
  return granularity === "month" ? fmtMonth(p.period_start) : fmtDate(p.period_start, false);
}

/** Split a series into runs of consecutive non-null values (gaps = no data). */
function segments(values: (number | null)[], x: (i: number) => number, y: (v: number) => number): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (cur.length) out.push(cur.join(" "));
      cur = [];
    } else {
      cur.push(`${x(i).toFixed(1)},${y(v).toFixed(1)}`);
    }
  });
  if (cur.length) out.push(cur.join(" "));
  return out;
}

/**
 * Units over time from the analytics API. Day granularity draws a line with
 * its moving averages; week and month draw bars. Days without records are
 * gaps, never zeros, and partial buckets are drawn lighter.
 */
export function SalesTrendChart({ points, granularity, maWindow }: Props) {
  const n = points.length;
  if (n === 0) return null;

  const isDay = granularity === "day";
  const values = points.map((p) => p.units);
  const maxVal = niceMax(
    Math.max(0, ...values.map((v) => v ?? 0), ...(isDay ? points.map((p) => p.sma ?? 0) : [])),
  );
  const slot = PLOT_W / n;
  const x = (i: number) => PAD.left + slot * (i + 0.5);
  const y = (v: number) => PAD.top + PLOT_H - (v / maxVal) * PLOT_H;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * maxVal);

  const labelEvery = Math.max(1, Math.ceil(n / 8));
  const labelIdx = points.map((_, i) => i).filter((i) => i % labelEvery === 0 || i === n - 1);
  // Avoid the last label colliding with the previous one.
  if (labelIdx.length > 1 && labelIdx[labelIdx.length - 1] - labelIdx[labelIdx.length - 2] < labelEvery / 2) {
    labelIdx.splice(labelIdx.length - 2, 1);
  }

  const hasPartial = points.some((p) => p.is_partial);
  const missing = points.filter((p) => p.units === null).length;

  return (
    <figure className="space-y-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-56 sm:h-64"
        role="img"
        aria-label={`Units sold per ${granularity}, ${n} ${granularity}s`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="#1a2b25"
              strokeWidth={1}
            />
            <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" fontSize={10} fill="#62786e">
              {fmtCompact(t)}
            </text>
          </g>
        ))}

        {isDay ? (
          <>
            {segments(values, x, y).map((pts, i) => (
              <polyline
                key={`u${i}`}
                points={pts}
                fill="none"
                stroke="#5fe3b0"
                strokeWidth={1.75}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            {segments(
              points.map((p) => p.sma),
              x,
              y,
            ).map((pts, i) => (
              <polyline
                key={`s${i}`}
                points={pts}
                fill="none"
                stroke="#f2b544"
                strokeWidth={2}
                strokeDasharray="6 4"
                strokeLinejoin="round"
              />
            ))}
            {/* Invisible hover targets with native tooltips */}
            {points.map((p, i) => (
              <rect
                key={p.period_start}
                x={x(i) - slot / 2}
                y={PAD.top}
                width={slot}
                height={PLOT_H}
                fill="transparent"
              >
                <title>
                  {`${bucketLabel(p, granularity)}: ${
                    p.units === null ? "no records" : `${fmtInt(p.units)} units`
                  }${p.sma !== null ? ` · ${maWindow}-day SMA ${fmtDec(p.sma)}` : ""}`}
                </title>
              </rect>
            ))}
          </>
        ) : (
          points.map((p, i) => {
            const v = p.units ?? 0;
            const barW = Math.max(2, slot * 0.7);
            return (
              <rect
                key={p.period_start}
                x={x(i) - barW / 2}
                y={y(v)}
                width={barW}
                height={Math.max(0, PAD.top + PLOT_H - y(v))}
                rx={2}
                fill="#5fe3b0"
                fillOpacity={p.is_partial ? 0.35 : 0.85}
                stroke={p.is_partial ? "#7fe6bf" : "none"}
                strokeDasharray={p.is_partial ? "3 2" : undefined}
              >
                <title>
                  {`${bucketLabel(p, granularity)}: ${
                    p.units === null ? "no records" : `${fmtInt(p.units)} units`
                  } · ${p.days_with_data}/${p.days_in_period} days with data${
                    p.is_partial ? " · partial period" : ""
                  }${p.avg_daily_units !== null ? ` · ${fmtDec(p.avg_daily_units)} units/day` : ""}`}
                </title>
              </rect>
            );
          })
        )}

        {labelIdx.map((i) => (
          <text
            key={`l${i}`}
            x={x(i)}
            y={H - 8}
            textAnchor="middle"
            fontSize={10}
            fill="#62786e"
          >
            {axisLabel(points[i], granularity)}
          </text>
        ))}
      </svg>

      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
        <span className="flex items-center gap-2">
          <span className="w-3 h-0.5 bg-indigo-500 rounded-full" />
          Units sold per {granularity}
        </span>
        {isDay && (
          <span className="flex items-center gap-2">
            <span className="w-3 border-t-2 border-dashed border-sky-400" />
            {maWindow}-day simple moving average
          </span>
        )}
        {!isDay && hasPartial && (
          <span>Lighter, outlined bars are partial {granularity}s — compare them by units/day.</span>
        )}
        {missing > 0 && (
          <span className="text-slate-500">
            {missing} {granularity}
            {missing === 1 ? "" : "s"} without records {isDay ? "shown as gaps" : "shown empty"} (not zero sales).
          </span>
        )}
      </figcaption>
    </figure>
  );
}
