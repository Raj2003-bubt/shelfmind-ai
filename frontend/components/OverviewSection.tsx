"use client";

import React from "react";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ForecastIcon,
  InventoryIcon,
  TransfersIcon,
} from "./Icons";
import { TabKey } from "./Sidebar";
import { isDemoMode } from "../lib/api";
import { LiveOverview } from "./overview/LiveOverview";

interface OverviewSectionProps {
  onNavigate: (tab: TabKey) => void;
}

/** Overview tab: live from GET /api/v1/overview when a backend is configured, a labelled illustration otherwise. */
export function OverviewSection({ onNavigate }: OverviewSectionProps) {
  return isDemoMode() ? <DemoOverview onNavigate={onNavigate} /> : <LiveOverview onNavigate={onNavigate} />;
}

function DemoOverview({ onNavigate }: OverviewSectionProps) {
  return (
    <div className="space-y-6">
      {/* Platform Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-950/70 via-slate-900 to-slate-900 border border-indigo-500/20 p-5 sm:p-6 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
              <span>Foundation Release v0.1.0</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-100 tracking-tight">
              ShelfMind AI Command Center
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
              Foundation prototype: the Next.js dashboard can check the FastAPI health endpoint, and every metric on this page is synthetic demo data. ML demand forecasting algorithms and operational PostgreSQL storage are scheduled for subsequent iterations.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("forecasting")}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors shadow-lg shadow-indigo-600/25"
            >
              Explore Forecasting Engine
            </button>
            <button
              type="button"
              onClick={() => onNavigate("transfers")}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            >
              View Stock Transfers
            </button>
          </div>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700/80 transition-all shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Active Monitored SKUs
            </span>
            <div className="p-2 rounded-xl bg-indigo-500/10 text-indigo-400">
              <InventoryIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-100">
              1,420
            </span>
            <span className="text-xs font-semibold text-slate-500">
              across 4 hubs
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300">
              SYNTHETIC
            </span>
            <span>Seed catalog ready</span>
          </div>
        </div>

        {/* Metric 2 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700/80 transition-all shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Stockout Risk Index
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
              <AlertTriangleIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-amber-400">
              12
            </span>
            <span className="text-xs font-semibold text-amber-500/80">
              critical SKUs
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400">
              DEMO ALERT
            </span>
            <span>&lt; 3 days DOI remaining</span>
          </div>
        </div>

        {/* Metric 3 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700/80 transition-all shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Forecast Model Horizon
            </span>
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-400">
              <ForecastIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-slate-100">
              7–90 d
            </span>
            <span className="text-xs font-semibold text-sky-400">7 models</span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-400">
              BACKTESTED
            </span>
            <span>Empirical 80% intervals (API)</span>
          </div>
        </div>

        {/* Metric 4 */}
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700/80 transition-all shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">
              Pending Rebalance Transfers
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-400">
              <TransfersIcon className="w-5 h-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black text-emerald-400">
              6
            </span>
            <span className="text-xs font-semibold text-emerald-500/80">
              routes pending
            </span>
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
              SIMULATED
            </span>
            <span>Overstock &rarr; Understock</span>
          </div>
        </div>
      </div>

      {/* Two Column Layout: Critical Risk Table & Architecture Roadmap */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Critical SKUs Table (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-800">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-100">
                  Critical Stockout Risk Watchlist
                </h3>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/20">
                  MOCK DATA
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Synthetic SKU inventory levels approaching or below the safety threshold
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("inventory")}
              className="text-xs font-semibold text-indigo-400 hover:text-indigo-300 self-start sm:self-auto"
            >
              Full Inventory Matrix &rarr;
            </button>
          </div>

          <div className="overflow-x-auto mt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
                  <th className="py-2.5 px-3">SKU Code</th>
                  <th className="py-2.5 px-3">Product Name</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Current Stock</th>
                  <th className="py-2.5 px-3 text-right">Reorder Point</th>
                  <th className="py-2.5 px-3 text-center">Urgency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-medium">
                <tr className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-3 font-mono text-indigo-300">SKU-1049</td>
                  <td className="py-3 px-3 text-slate-200">Organic Almond Milk 1L</td>
                  <td className="py-3 px-3 text-slate-400">Dairy Alternatives</td>
                  <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">14 units</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">45 units</td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/20">
                      High (1.2d DOI)
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-3 font-mono text-indigo-300">SKU-2081</td>
                  <td className="py-3 px-3 text-slate-200">Arabica Espresso Beans 500g</td>
                  <td className="py-3 px-3 text-slate-400">Beverages</td>
                  <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">22 units</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">60 units</td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400 border border-red-500/20">
                      High (1.8d DOI)
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-3 font-mono text-indigo-300">SKU-3104</td>
                  <td className="py-3 px-3 text-slate-200">Gluten-Free Oats 750g</td>
                  <td className="py-3 px-3 text-slate-400">Breakfast</td>
                  <td className="py-3 px-3 text-right font-mono text-amber-400 font-bold">38 units</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">55 units</td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/20">
                      Medium (3.1d DOI)
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-3 font-mono text-indigo-300">SKU-4421</td>
                  <td className="py-3 px-3 text-slate-200">Extra Virgin Olive Oil 500ml</td>
                  <td className="py-3 px-3 text-slate-400">Pantry</td>
                  <td className="py-3 px-3 text-right font-mono text-amber-400 font-bold">41 units</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">65 units</td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400 border border-amber-500/20">
                      Medium (3.4d DOI)
                    </span>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-3 font-mono text-indigo-300">SKU-5190</td>
                  <td className="py-3 px-3 text-slate-200">Electrolyte Sparkling Water 12pk</td>
                  <td className="py-3 px-3 text-slate-400">Beverages</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-200 font-bold">58 units</td>
                  <td className="py-3 px-3 text-right font-mono text-slate-300">70 units</td>
                  <td className="py-3 px-3 text-center">
                    <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-700 text-slate-300">
                      Moderate (4.5d DOI)
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Architecture & Roadmap Status (1 col) */}
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-slate-100">
                Foundation Architecture
              </h3>
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/20">
                ACTIVE
              </span>
            </div>

            <div className="mt-4 space-y-3.5">
              <div className="flex items-start gap-3">
                <div className="p-1 rounded-full bg-emerald-500/10 text-emerald-400 mt-0.5">
                  <CheckCircleIcon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">
                    Next.js 16 App Router
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    TypeScript, Tailwind CSS v4, responsive layout with mobile drawer.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-1 rounded-full bg-emerald-500/10 text-emerald-400 mt-0.5">
                  <CheckCircleIcon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">
                    FastAPI Async Backend
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Python 3.12, Uvicorn, health checks, and verified Pytest suite.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-1 rounded-full bg-emerald-500/10 text-emerald-400 mt-0.5">
                  <CheckCircleIcon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">
                    Data, Analytics &amp; Forecasting
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    PostgreSQL ingestion, sales analytics, backtested store × SKU forecasts (API).
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-1 rounded-full bg-emerald-500/10 text-emerald-400 mt-0.5">
                  <CheckCircleIcon className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-200">
                    Inventory Optimization
                  </h4>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Safety stock, reorder points and order quantities per store × SKU (API).
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="p-1 rounded-full bg-slate-800 text-slate-500 mt-0.5">
                  <span className="block w-4 h-4 rounded-full border border-slate-600 text-center text-[10px] leading-3">
                    &rarr;
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-slate-300">
                    Next: Stock Transfers
                  </h4>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Rebalancing overstock to understocked stores.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-800">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400">
              <span className="font-semibold text-slate-300">Design Contract: </span>
              Foundation prototype: all operational figures shown here are synthetic demo values, not live business results.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
