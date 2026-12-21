"use client";

import { useId, useMemo, useState } from "react";

/** Inverse of the standard normal CDF (Acklam's rational approximation, error below 1.2e-9). */
function zFor(p: number): number {
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269,
    -30.66479806614716, 2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866,
    66.80131188771972, -13.28068155288572,
  ];
  const c = [
    -0.007784894002430293, -0.3223964580411365, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    0.007784695709041462, 0.3224671290700398, 2.445134137142996,
    3.754408661907416,
  ];
  const low = 0.02425;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p > 1 - low) return -zFor(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) *
      q) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}

const REVIEW_DAYS = 7;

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
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="text-sm text-slate-300">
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
        className="mt-2 w-full"
      />
    </div>
  );
}

/** Stock over two order cycles when demand runs exactly at its average. */
function StockChart({
  d,
  lead,
  ss,
  rop,
}: {
  d: number;
  lead: number;
  ss: number;
  rop: number;
}) {
  const W = 560;
  const H = 230;
  const pad = { l: 8, r: 8, t: 16, b: 10 };
  const top = rop + REVIEW_DAYS * d; // order-up-to for this example
  const cycle = REVIEW_DAYS + lead;
  const days = cycle * 2;
  const x = (t: number) => pad.l + (t / days) * (W - pad.l - pad.r);
  const y = (u: number) => H - pad.b - (u / (top * 1.08)) * (H - pad.t - pad.b);

  // Expected path: falls at d per day, the order goes out at the reorder point (after REVIEW_DAYS here)
  // and lands L days later with the safety stock still on the shelf.
  const pts: [number, number][] = [
    [0, top],
    [cycle, ss],
    [cycle, top],
    [days, ss],
  ];
  const path = pts
    .map(
      ([t, u], i) =>
        `${i === 0 ? "M" : "L"}${x(t).toFixed(1)},${y(u).toFixed(1)}`,
    )
    .join(" ");
  const orders = [REVIEW_DAYS, cycle + REVIEW_DAYS];
  const deliveries = [cycle, days];

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Stock falls from ${Math.round(top)} units; an order goes out at the reorder point of ${Math.round(rop)} and arrives ${lead} days later, when about ${Math.round(ss)} units of safety stock are left.`}
    >
      <rect
        x={pad.l}
        y={y(ss)}
        width={W - pad.l - pad.r}
        height={Math.max(0, y(0) - y(ss))}
        fill="rgb(95 227 176 / 0.10)"
      />
      <line
        x1={pad.l}
        x2={W - pad.r}
        y1={y(0)}
        y2={y(0)}
        stroke="rgb(228 238 233 / 0.18)"
      />
      <line
        x1={pad.l}
        x2={W - pad.r}
        y1={y(rop)}
        y2={y(rop)}
        stroke="#f2b544"
        strokeDasharray="5 5"
        strokeWidth="1.5"
      />
      <text
        x={pad.l + 4}
        y={y(rop) - 7}
        textAnchor="start"
        className="fill-lamp-soft font-mono text-[15px]"
      >
        reorder point {Math.round(rop)}
      </text>
      <text
        x={pad.l + 4}
        y={y(ss) - 7}
        textAnchor="start"
        className="fill-mint font-mono text-[15px]"
      >
        safety stock {Math.round(ss)}
      </text>
      <path
        d={path}
        fill="none"
        stroke="#e4eee9"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {orders.map((t) => (
        <circle key={`o${t}`} cx={x(t)} cy={y(rop)} r="4.5" fill="#f2b544" />
      ))}
      {deliveries.map((t) => (
        <circle key={`d${t}`} cx={x(t)} cy={y(ss)} r="4.5" fill="#5fe3b0" />
      ))}
    </svg>
  );
}

/** The dashboard's reorder-point formula with example inputs a visitor can change. */
export function ReorderMath() {
  const [daily, setDaily] = useState(12);
  const [sigma, setSigma] = useState(5);
  const [lead, setLead] = useState(6);
  const [leadSd, setLeadSd] = useState(1);
  const [level, setLevel] = useState(0.95);

  const r = useMemo(() => {
    const z = zFor(level);
    const ss =
      z * Math.sqrt(lead * sigma * sigma + daily * daily * leadSd * leadSd);
    return { z, ss, rop: daily * lead + ss };
  }, [daily, sigma, lead, leadSd, level]);

  return (
    <section
      aria-labelledby="try-math"
      className="relative bg-night px-5 py-24 sm:px-8"
    >
      <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1fr_1.35fr] lg:gap-16">
        <div>
          <h2
            id="try-math"
            className="font-display text-[clamp(1.9rem,3.6vw,3rem)] text-slate-50"
          >
            When should you reorder?
          </h2>
          <p className="mt-5 max-w-[46ch] leading-relaxed text-slate-300">
            The dashboard answers this for every product in every shop. Here is
            the same formula with example numbers you can change. Watch how a
            longer or less reliable delivery needs a bigger cushion.
          </p>
          <div className="mt-8 space-y-6">
            <Slider
              label="Average sales per day"
              value={daily}
              display={`${daily} units`}
              min={1}
              max={60}
              step={1}
              onChange={setDaily}
            />
            <Slider
              label="Daily sales can be off by"
              value={sigma}
              display={`± ${sigma} units`}
              min={0}
              max={20}
              step={0.5}
              onChange={setSigma}
            />
            <Slider
              label="Supplier delivers in"
              value={lead}
              display={`${lead} days`}
              min={1}
              max={21}
              step={1}
              onChange={setLead}
            />
            <Slider
              label="Delivery can be late or early by"
              value={leadSd}
              display={`± ${leadSd} days`}
              min={0}
              max={5}
              step={0.5}
              onChange={setLeadSd}
            />
            <Slider
              label="Chance of not running out"
              value={level}
              display={`${(level * 100).toFixed(1)}%`}
              min={0.8}
              max={0.995}
              step={0.005}
              onChange={(v) => setLevel(Math.round(v * 1000) / 1000)}
            />
          </div>
        </div>

        <div className="lg:pt-2">
          <div className="rounded-3xl border border-slate-100/10 bg-aisle/70 p-6 sm:p-8">
            <dl className="grid grid-cols-2 gap-6" aria-live="polite">
              <div>
                <dt className="text-sm text-slate-400">
                  Reorder when stock falls to
                </dt>
                <dd className="font-display mt-2 text-[clamp(2.6rem,5vw,4rem)] text-lamp">
                  {Math.round(r.rop)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-slate-400">
                  of which safety stock
                </dt>
                <dd className="font-display mt-2 text-[clamp(2.6rem,5vw,4rem)] text-mint">
                  {Math.round(r.ss)}
                </dd>
              </div>
            </dl>
            <figure className="mt-6">
              <StockChart d={daily} lead={lead} ss={r.ss} rop={r.rop} />
              <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-400">
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-lamp" />
                  Order goes out
                </span>
                <span className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-mint" />
                  Delivery arrives {lead} days later
                </span>
                <span>Stock shown when sales run at their average</span>
              </figcaption>
            </figure>
            <div className="mt-6 space-y-1 font-mono text-[13px] leading-relaxed text-slate-400">
              <p>
                safety stock = z × √(L·σ² + d²·σ<sub>L</sub>²) ={" "}
                {r.z.toFixed(2)} × √({lead}·{sigma}² + {daily}²·{leadSd}²) ={" "}
                <span className="text-mint">{r.ss.toFixed(1)}</span>
              </p>
              <p>
                reorder point = d × L + safety stock = {daily} × {lead} +{" "}
                {r.ss.toFixed(1)} ={" "}
                <span className="text-lamp-soft">{r.rop.toFixed(1)}</span>
              </p>
            </div>
            <p className="mt-5 text-xs text-slate-500">
              Example numbers only. In the dashboard, d and σ come from each
              product&apos;s forecast and its measured backtest error, and L
              from the supplier.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
