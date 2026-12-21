"use client";

import React, { useState } from "react";
import { AnalyticsIcon } from "./Icons";
import { getSalesChartData, TimeRange } from "../lib/syntheticData";
import { isDemoMode } from "../lib/api";
import { LiveSalesAnalytics } from "./analytics/LiveSalesAnalytics";

/**
 * Sales Analytics tab.
 * - Backend configured (NEXT_PUBLIC_API_URL): live figures from the analytics API,
 *   labelled with the data source the API reports (synthetic / imported / mixed).
 * - Demo mode (no backend): a static synthetic illustration, clearly labelled.
 */
export function SalesAnalyticsSection() {
  return isDemoMode() ? <DemoSalesAnalytics /> : <LiveSalesAnalytics />;
}

function DemoSalesAnalytics() {
  const [timeRange, setTimeRange] = useState<TimeRange>("30d");
  const chart = getSalesChartData(timeRange);

  return (
    <div className="space-y-6">
      {/* Demo Mode Header Banner */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              DEMO MODE — NO BACKEND CONFIGURED
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400">
              STATIC SYNTHETIC ILLUSTRATION
            </span>
          </div>
          <h2 className="font-display text-2xl text-slate-50">
            Sales Velocity &amp; Historical Demand Analytics
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
            The analytics API computes sales velocity, ABC classes, demand
            variability, trends and seasonality from imported daily sales. This
            deployment has no backend connected, so the chart and class cards
            below are a static illustration, not computed results. Set
            NEXT_PUBLIC_API_URL to view live analytics.
          </p>
        </div>

        {/* Timeframe Selector */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-950/80 border border-slate-800 self-start md:self-auto">
          {(["7d", "30d", "90d"] as const).map((range) => (
            <button
              key={range}
              type="button"
              onClick={() => setTimeRange(range)}
              aria-pressed={timeRange === range}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                timeRange === range
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {range.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Synthetic Historical Trend Chart */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <AnalyticsIcon className="w-4 h-4 text-indigo-400" />
              Aggregate Sales Velocity vs. Moving Average (
              {timeRange.toUpperCase()} Simulated Window)
            </h3>
            <p className="text-xs text-slate-400">
              Visualizing baseline retail demand patterns with{" "}
              {chart.emaLabel.toLowerCase()} smoothing curve
            </p>
          </div>
          <span className="text-[11px] text-slate-500 font-mono">
            Source: static demo data
          </span>
        </div>

        {/* SVG Synthetic Visualizer */}
        <div className="h-56 w-full rounded-xl bg-slate-950/70 border border-slate-800/80 p-4 flex flex-col justify-between relative overflow-hidden">
          {/* Subtle grid lines */}
          <div className="absolute inset-0 flex flex-col justify-between p-4 pointer-events-none opacity-20">
            <div className="border-b border-slate-700 w-full" />
            <div className="border-b border-slate-700 w-full" />
            <div className="border-b border-slate-700 w-full" />
            <div className="border-b border-slate-700 w-full" />
          </div>

          {/* SVG Trend Lines */}
          <div className="relative z-10 w-full h-full flex items-end">
            <svg
              className="w-full h-40 overflow-visible"
              viewBox="0 0 700 160"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#5fe3b0" stopOpacity="0.3" />
                  <stop offset="100%" stopColor="#5fe3b0" stopOpacity="0.0" />
                </linearGradient>
              </defs>
              {/* Shaded Area */}
              <polygon
                points={chart.areaPoints}
                fill="url(#areaGradient)"
              />
              {/* Primary Curve */}
              <polyline
                fill="none"
                stroke="#5fe3b0"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={chart.primaryPoints}
              />
              {/* Moving Average Line (dashed) */}
              <polyline
                fill="none"
                stroke="#f2b544"
                strokeWidth="2"
                strokeDasharray="6 4"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={chart.emaPoints}
              />
            </svg>
          </div>

          {/* Bottom Time Axis — labels match selected window */}
          <div className="relative z-10 flex justify-between text-[10px] text-slate-500 font-mono pt-2 border-t border-slate-800">
            {chart.labels.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs pt-1">
          <div className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-indigo-500 rounded-full" />
            <span className="text-slate-300">Daily Demand (Synthetic Units)</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-3 h-0.5 bg-sky-400 border-b border-dashed border-sky-400" />
            <span className="text-slate-400">{chart.emaLabel} (Synthetic)</span>
          </div>
          <div className="ml-auto text-[11px] text-slate-500 italic">
            * Static synthetic illustration — not derived from real transactions.
          </div>
        </div>
      </div>

      {/* SKU Velocity Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Fast Movers */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Class A &bull; Fast Movers
            </h4>
            <span className="text-xs font-bold text-slate-200">18% of SKUs</span>
          </div>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            Turnover rate &gt; 8x/quarter. High replenishment frequency, minimal
            safety buffer tolerance.
          </p>
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-xs text-slate-400">
            <span>Target Service Level</span>
            <span className="font-semibold text-emerald-400">98.5%</span>
          </div>
        </div>

        {/* Medium Velocity */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Class B &bull; Steady Velocity
            </h4>
            <span className="text-xs font-bold text-slate-200">54% of SKUs</span>
          </div>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            Turnover rate 3x – 8x/quarter. Consistent baseline demand, primary
            candidates for automated reordering.
          </p>
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-xs text-slate-400">
            <span>Target Service Level</span>
            <span className="font-semibold text-sky-400">95.0%</span>
          </div>
        </div>

        {/* Slow / Long-tail */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Class C &bull; Slow Movers
            </h4>
            <span className="text-xs font-bold text-slate-200">28% of SKUs</span>
          </div>
          <p className="text-xs text-slate-400 mt-2 leading-relaxed">
            Turnover rate &lt; 3x/quarter. High holding cost risk, requires stock
            consolidation across network stores.
          </p>
          <div className="mt-4 pt-3 border-t border-slate-800/80 flex justify-between text-xs text-slate-400">
            <span>Target Service Level</span>
            <span className="font-semibold text-amber-400">90.0%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
