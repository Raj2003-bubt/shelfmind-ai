"use client";

import React, { useState } from "react";
import { ForecastIcon } from "./Icons";
import { isDemoMode } from "../lib/api";
import { LiveDemandForecasting } from "./forecast/LiveDemandForecasting";

/**
 * Demand Forecasting tab.
 * - Backend configured: live runs from the forecasting API (models, backtests, intervals).
 * - Demo mode: a static illustration, clearly labelled.
 */
export function DemandForecastingSection() {
  return isDemoMode() ? <DemoDemandForecasting /> : <LiveDemandForecasting />;
}

function DemoDemandForecasting() {
  const [selectedModel, setSelectedModel] = useState<
    "holt_winters" | "gradient_boosting" | "per_series"
  >("per_series");
  const [horizon, setHorizon] = useState<"7d" | "30d">("7d");

  /**
   * Returns horizon-specific axis labels.
   * For a 7-day horizon the right half shows +3, +5, +7 days (not +14/+30).
   * For a 30-day horizon the right half shows +10, +20, +30 days.
   */
  const axisLabels =
    horizon === "7d"
      ? ["T-14 (Actuals)", "T-7 (Actuals)", "T-0 (Now)", "+3 Days", "+5 Days", "+7 Days"]
      : ["T-30 (Actuals)", "T-15 (Actuals)", "T-0 (Now)", "+10 Days", "+20 Days", "+30 Days"];

  const modelLabel =
    selectedModel === "per_series"
      ? "Best model per series"
      : selectedModel === "holt_winters"
      ? "Holt-Winters"
      : "Gradient boosting";

  return (
    <div className="space-y-6">
      {/* Module Overview Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              DEMO MODE — NO BACKEND CONFIGURED
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-400">
              STATIC ILLUSTRATION
            </span>
          </div>
          <h2 className="font-display text-2xl text-slate-50">
            Multi-Horizon Time-Series Forecasting
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
            The forecasting API backtests seven models per store × SKU and
            forecasts daily units with an empirical 80% interval. No backend is
            connected here, so the chart and table below are a static
            illustration, not model output. Set NEXT_PUBLIC_API_URL to run real
            forecasts.
          </p>
        </div>

        {/* Model & Horizon Selectors */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
          {/* Horizon Toggle */}
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/80 border border-slate-800 text-xs">
            <button
              type="button"
              onClick={() => setHorizon("7d")}
              aria-pressed={horizon === "7d"}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                horizon === "7d"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              7-Day Horizon
            </button>
            <button
              type="button"
              onClick={() => setHorizon("30d")}
              aria-pressed={horizon === "30d"}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                horizon === "30d"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              30-Day Horizon
            </button>
          </div>

          {/* Model Candidate Selector */}
          <label htmlFor="model-candidate-select" className="sr-only">
            Model shown in the illustration (no model runs in demo mode)
          </label>
          <select
            id="model-candidate-select"
            value={selectedModel}
            onChange={(e) =>
              setSelectedModel(
                e.target.value as "holt_winters" | "gradient_boosting" | "per_series"
              )
            }
            className="bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 font-semibold focus:outline-none focus:ring-1 focus:ring-indigo-500"
          >
            <option value="per_series">Illustration: best model per series</option>
            <option value="holt_winters">Illustration: Holt-Winters</option>
            <option value="gradient_boosting">Illustration: Gradient boosting</option>
          </select>
        </div>
      </div>

      {/* Probabilistic Forecast Curve Mockup */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <ForecastIcon className="w-4 h-4 text-indigo-400" />
              Probabilistic Projection Envelope ({horizon.toUpperCase()} Window
              &bull; {modelLabel})
            </h3>
            <p className="text-xs text-slate-400">
              Illustrating median forecast (P50) with synthetic P10–P90
              prediction interval band — not a trained model output
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            <span>STATIC SYNTHETIC ILLUSTRATION</span>
          </div>
        </div>

        {/* SVG Forecast Visualization */}
        <div className="h-60 w-full rounded-xl bg-slate-950/70 border border-slate-800/80 p-4 flex flex-col justify-between relative overflow-hidden">
          {/* Historical vs Forecast Boundary Divider */}
          <div className="absolute top-0 bottom-8 left-[45%] w-px border-r border-dashed border-slate-600 z-10 flex flex-col items-center">
            <span className="bg-slate-800 text-slate-300 px-1.5 py-0.5 rounded text-[9px] font-mono -mt-1 font-semibold">
              Forecast Boundary (T-0)
            </span>
          </div>

          {/* SVG Canvas */}
          <div className="relative z-10 w-full h-full flex items-end">
            <svg
              className="w-full h-44 overflow-visible"
              viewBox="0 0 700 170"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                {/* Prediction Interval Band Gradient */}
                <linearGradient id="bandGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#7fe6bf" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#7fe6bf" stopOpacity="0.05" />
                </linearGradient>
              </defs>

              {/* Historical Curve (Left 45%) */}
              <polyline
                fill="none"
                stroke="#849a90"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="0,115 50,120 100,95 150,110 200,85 250,90 315,75"
              />

              {/* P10–P90 Prediction Interval Band (Right 55%) */}
              <polygon
                points="315,75 380,45 440,30 500,40 560,20 620,35 700,10 700,105 620,120 560,110 500,125 440,115 380,105 315,75"
                fill="url(#bandGradient)"
              />

              {/* Upper P90 Boundary (dashed) */}
              <polyline
                fill="none"
                stroke="#7fe6bf"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                points="315,75 380,45 440,30 500,40 560,20 620,35 700,10"
              />

              {/* Median Forecast P50 (Bold Indigo) */}
              <polyline
                fill="none"
                stroke="#5fe3b0"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points="315,75 380,72 440,68 500,75 560,60 620,70 700,50"
              />

              {/* Lower P10 Boundary (dashed) */}
              <polyline
                fill="none"
                stroke="#7fe6bf"
                strokeWidth="1.5"
                strokeDasharray="4 3"
                points="315,75 380,105 440,115 500,125 560,110 620,120 700,105"
              />
            </svg>
          </div>

          {/* Time Axis Labels — consistent with selected horizon */}
          <div className="relative z-10 flex justify-between text-[10px] text-slate-500 font-mono pt-2 border-t border-slate-800">
            {axisLabels.map((label, i) => (
              <span
                key={label}
                className={i === 2 ? "text-indigo-400 font-bold" : ""}
              >
                {label}
              </span>
            ))}
          </div>
        </div>

        {/* Legend & Details */}
        <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
          <div className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-slate-400 rounded-full" />
            <span className="text-slate-300">Observed Sales (Actuals)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-1 bg-indigo-500 rounded-full" />
            <span className="text-indigo-300 font-semibold">P50 Median Forecast</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-2 bg-indigo-500/20 border border-indigo-400/40 rounded" />
            <span className="text-slate-400">
              P10–P90 Prediction Interval (illustrative — not a validated confidence band)
            </span>
          </div>
        </div>
      </div>

      {/* Planned SKU Inference Queue */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-100">
              SKU Forecast Table (Illustration)
            </h3>
            <p className="text-xs text-slate-400">
              With a backend connected, rows come from{" "}
              <code className="text-indigo-300 font-mono">
                GET /api/v1/forecast/runs/&#123;id&#125;/series
              </code>
            </p>
          </div>
          <span className="text-[11px] font-mono text-slate-500">
            Static example rows
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3">Category</th>
                <th className="py-2.5 px-3 text-right">Projected P50 (Synthetic)</th>
                <th className="py-2.5 px-3 text-right">P10 &ndash; P90 Range</th>
                <th className="py-2.5 px-3 text-center">Seasonal Signal</th>
                <th className="py-2.5 px-3 text-center">Target Algorithm</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-1049</td>
                <td className="py-3 px-3 text-slate-200">Dairy Alternatives</td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">
                  142 units
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-400">
                  [124 &ndash; 165]
                </td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-400">
                    +18% Surge Expected
                  </span>
                </td>
                <td className="py-3 px-3 text-center font-mono text-slate-400">
                  Holt-Winters (example)
                </td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-2081</td>
                <td className="py-3 px-3 text-slate-200">Beverages</td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">
                  98 units
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-400">
                  [88 &ndash; 114]
                </td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">
                    Normal Baseline
                  </span>
                </td>
                <td className="py-3 px-3 text-center font-mono text-slate-400">
                  Gradient boosting (example)
                </td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-3104</td>
                <td className="py-3 px-3 text-slate-200">Breakfast</td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">
                  75 units
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-400">
                  [62 &ndash; 89]
                </td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400">
                    Promotion Flagged
                  </span>
                </td>
                <td className="py-3 px-3 text-center font-mono text-slate-400">
                  Croston SBA (example)
                </td>
              </tr>
            </tbody>
          </table>
          <p className="text-[11px] text-slate-500 italic mt-2">
            * All values are static synthetic examples, not model output.
          </p>
        </div>
      </div>
    </div>
  );
}
