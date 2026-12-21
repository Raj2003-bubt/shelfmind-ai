"use client";

import React from "react";
import { AlertTriangleIcon, CheckCircleIcon, InventoryIcon } from "./Icons";
import { isDemoMode } from "../lib/api";
import { LiveInventoryHealth } from "./inventory/LiveInventoryHealth";

/**
 * Inventory Health tab.
 * - Backend configured: replenishment plans from the inventory API.
 * - Demo mode: a static illustration, clearly labelled.
 */
export function InventoryHealthSection() {
  return isDemoMode() ? <DemoInventoryHealth /> : <LiveInventoryHealth />;
}

function DemoInventoryHealth() {
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-400 border border-indigo-500/30">
              DEMO MODE
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-400">
              STATIC ILLUSTRATION · NOT FROM DATA
            </span>
          </div>
          <h2 className="font-display text-2xl text-slate-50">
            Inventory Health &amp; Safety Stock Buffer Calibration
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
            An illustration of this view with invented numbers. Connect a backend (NEXT_PUBLIC_API_URL) to compute
            safety stock, reorder points and order quantities per store and SKU from backtested forecasts.
          </p>
        </div>
      </div>

      {/* Stock Health Composition & Mathematical Model */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Health Ratio Bar (2 cols) */}
        <div className="lg:col-span-2 p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              <InventoryIcon className="w-4 h-4 text-indigo-400" />
              Network Inventory Composition (Simulated Sample)
            </h3>
            <span className="text-xs text-slate-500 font-mono">Illustrative figures</span>
          </div>

          {/* Segmented Progress Bar */}
          <div className="h-5 w-full rounded-xl bg-slate-950 overflow-hidden flex p-0.5 gap-1 border border-slate-800">
            <div
              style={{ width: "68%" }}
              title="Healthy Buffer: 68%"
              className="h-full rounded-lg bg-emerald-500/80 hover:bg-emerald-400 transition-colors"
            />
            <div
              style={{ width: "18%" }}
              title="Overstocked: 18%"
              className="h-full rounded-lg bg-sky-500/80 hover:bg-sky-400 transition-colors"
            />
            <div
              style={{ width: "14%" }}
              title="Stockout Risk: 14%"
              className="h-full rounded-lg bg-amber-500/80 hover:bg-amber-400 transition-colors"
            />
          </div>

          {/* Legend Items */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="flex items-center gap-2">
                <CheckCircleIcon className="w-4 h-4 text-emerald-400" />
                <span className="font-semibold text-slate-200">Optimal Range</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold text-emerald-400">68%</span>
                <span className="text-[11px] text-slate-500">7 &ndash; 21 Days DOI</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded-full bg-sky-500/20 text-sky-400 border border-sky-400/40 flex items-center justify-center font-bold text-[10px]">
                  +
                </span>
                <span className="font-semibold text-slate-200">Overstocked</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold text-sky-400">18%</span>
                <span className="text-[11px] text-slate-500">&gt; 35 Days DOI</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/80">
              <div className="flex items-center gap-2">
                <AlertTriangleIcon className="w-4 h-4 text-amber-400" />
                <span className="font-semibold text-slate-200">Stockout Risk</span>
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-lg font-bold text-amber-400">14%</span>
                <span className="text-[11px] text-slate-500">&lt; 4 Days DOI</span>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Safety Stock Equation (1 col) */}
        <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-100 pb-2 border-b border-slate-800">
              Reorder Model (computed by the API)
            </h3>
            <p className="text-xs text-slate-400 mt-2 leading-relaxed">
              With a backend connected, each store &times; SKU gets a reorder point from lead-time demand and
              forecast error:
            </p>

            <div className="mt-4 p-3 rounded-xl bg-slate-950 border border-slate-800/80 font-mono text-center">
              <div className="text-xs text-indigo-300 font-bold">
                s = D(L) + SS(L)
              </div>
              <div className="text-[10px] text-slate-400 mt-1">
                SS(T) = z &times; &radic;(T &times; &sigma;<sup>2</sup> + d<sup>2</sup> &times; &sigma;<sub>L</sub><sup>2</sup>)
              </div>
            </div>

            <div className="mt-3 space-y-1.5 text-[11px] text-slate-400">
              <div className="flex justify-between">
                <span>d = Average daily forecast</span>
                <span className="text-slate-500">Selected model</span>
              </div>
              <div className="flex justify-between">
                <span>&sigma; = Forecast error</span>
                <span className="text-slate-500">Backtest RMSE</span>
              </div>
              <div className="flex justify-between">
                <span>L &plusmn; &sigma;<sub>L</sub> = Lead time</span>
                <span className="text-slate-500">Supplier data</span>
              </div>
              <div className="flex justify-between">
                <span>z = Service level factor</span>
                <span className="text-slate-500">e.g., 95% = 1.645</span>
              </div>
            </div>
          </div>

          <div className="mt-4 pt-3 border-t border-slate-800 text-[10px] text-slate-500 italic">
            * Order-up-to S = D(R + L) + SS(R + L); order &lceil;S &minus; (on hand + on order)&rceil; at each review.
          </div>
        </div>
      </div>

      {/* Synthetic Health Breakdown Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-100">
              SKU Inventory Health Diagnostics
            </h3>
            <p className="text-xs text-slate-400">
              Invented example rows, not computed from any data
            </p>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">
            SYNTHETIC DEMO
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3">Product Name</th>
                <th className="py-2.5 px-3 text-right">On Hand</th>
                <th className="py-2.5 px-3 text-right">DOI (Days)</th>
                <th className="py-2.5 px-3 text-right">Safety Stock</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-3 text-right">Example Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-1049</td>
                <td className="py-3 px-3 text-slate-200">Organic Almond Milk 1L</td>
                <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">14</td>
                <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">1.2d</td>
                <td className="py-3 px-3 text-right font-mono text-slate-300">30</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400">
                    Critical Deficit
                  </span>
                </td>
                <td className="py-3 px-3 text-right text-indigo-300 font-semibold">
                  Trigger PO + Transfer
                </td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-2081</td>
                <td className="py-3 px-3 text-slate-200">Arabica Espresso Beans 500g</td>
                <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">22</td>
                <td className="py-3 px-3 text-right font-mono text-red-400 font-bold">1.8d</td>
                <td className="py-3 px-3 text-right font-mono text-slate-300">40</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400">
                    Critical Deficit
                  </span>
                </td>
                <td className="py-3 px-3 text-right text-indigo-300 font-semibold">
                  Trigger PO + Transfer
                </td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-7712</td>
                <td className="py-3 px-3 text-slate-200">Stainless Steel Water Bottle 750ml</td>
                <td className="py-3 px-3 text-right font-mono text-sky-400 font-bold">340</td>
                <td className="py-3 px-3 text-right font-mono text-sky-400 font-bold">48.0d</td>
                <td className="py-3 px-3 text-right font-mono text-slate-300">60</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-400">
                    Overstocked
                  </span>
                </td>
                <td className="py-3 px-3 text-right text-sky-300 font-semibold">
                  Outbound Rebalance
                </td>
              </tr>
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">SKU-8901</td>
                <td className="py-3 px-3 text-slate-200">Whole Grain Bread 500g</td>
                <td className="py-3 px-3 text-right font-mono text-slate-200 font-bold">85</td>
                <td className="py-3 px-3 text-right font-mono text-emerald-400 font-bold">12.5d</td>
                <td className="py-3 px-3 text-right font-mono text-slate-300">40</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-400">
                    Healthy Buffer
                  </span>
                </td>
                <td className="py-3 px-3 text-right text-slate-400">No Action Required</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
