"use client";

import React from "react";
import { TransfersIcon } from "./Icons";
import { isDemoMode } from "../lib/api";
import { LiveStockTransfers } from "./transfers/LiveStockTransfers";

/** Stock Transfers tab: live from the API when a backend is configured, a labelled illustration otherwise. */
export function StockTransfersSection() {
  return isDemoMode() ? <DemoStockTransfers /> : <LiveStockTransfers />;
}

function DemoStockTransfers() {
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
            Lateral Transshipment &amp; Inter-Store Balancing
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
            Invented example rows. With a backend connected, transfers are computed from the latest inventory plan: stores above their order-up-to level send surplus to stores that are out of stock or below their reorder point.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            disabled
            title="Illustration only"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 text-slate-500 border border-slate-700/60 cursor-not-allowed opacity-80"
          >
            Execute All Approved (Disabled)
          </button>
        </div>
      </div>

      {/* Network Overview Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-xs font-medium text-slate-400">
            Pending Recommendations
          </span>
          <div className="mt-2 text-2xl font-black text-slate-100">
            6 Routes
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            4 origin stores &bull; 3 target stores (3 sample rows shown below)
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-xs font-medium text-slate-400">
            Simulated Revenue Protected
          </span>
          <div className="mt-2 text-2xl font-black text-emerald-400">
            $4,820 (Est.)
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Against lost sales penalties
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
          <span className="text-xs font-medium text-slate-400">
            Simulated Freight Overhead
          </span>
          <div className="mt-2 text-2xl font-black text-slate-300">
            $340 (Est.)
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            Local courier intra-city transit
          </p>
        </div>
      </div>

      {/* Recommended Transfers Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
              <TransfersIcon className="w-4 h-4 text-indigo-400" />
              Active Transfer Recommendation Queue
            </h3>
            <p className="text-xs text-slate-400">
              Showing 3 of 6 simulated routes — computed by lateral stock
              rebalancing heuristics (non-operational demo)
            </p>
          </div>
          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
            NON-OPERATIONAL DEMO
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 uppercase tracking-wider font-semibold">
                <th className="py-2.5 px-3">Route ID</th>
                <th className="py-2.5 px-3">SKU &amp; Item</th>
                <th className="py-2.5 px-3">Origin Store (Overstock)</th>
                <th className="py-2.5 px-3">Destination Store (Deficit)</th>
                <th className="py-2.5 px-3 text-right">Transfer Qty</th>
                <th className="py-2.5 px-3 text-center">Urgency</th>
                <th className="py-2.5 px-3 text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-medium">
              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">TR-801</td>
                <td className="py-3 px-3">
                  <div className="font-semibold text-slate-200">SKU-1049</div>
                  <div className="text-[11px] text-slate-400">Organic Almond Milk 1L</div>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #104 (Harbor Square)
                  <span className="block text-[10px] text-slate-500 font-mono">Excess: +38 units</span>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #101 (Downtown Flagship)
                  <span className="block text-[10px] text-red-400 font-mono">Deficit: -31 units</span>
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">25 units</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400">
                    High Priority
                  </span>
                </td>
                <td className="py-3 px-3 text-center">
                  <button
                    type="button"
                    disabled
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-500 border border-slate-700/60 cursor-not-allowed"
                  >
                    Simulate Approval
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">TR-802</td>
                <td className="py-3 px-3">
                  <div className="font-semibold text-slate-200">SKU-2081</div>
                  <div className="text-[11px] text-slate-400">Arabica Espresso Beans 500g</div>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #102 (Westside Center)
                  <span className="block text-[10px] text-slate-500 font-mono">Excess: +52 units</span>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #101 (Downtown Flagship)
                  <span className="block text-[10px] text-red-400 font-mono">Deficit: -38 units</span>
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">30 units</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-400">
                    High Priority
                  </span>
                </td>
                <td className="py-3 px-3 text-center">
                  <button
                    type="button"
                    disabled
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-500 border border-slate-700/60 cursor-not-allowed"
                  >
                    Simulate Approval
                  </button>
                </td>
              </tr>

              <tr className="hover:bg-slate-800/30">
                <td className="py-3 px-3 font-mono text-indigo-300">TR-803</td>
                <td className="py-3 px-3">
                  <div className="font-semibold text-slate-200">SKU-7712</div>
                  <div className="text-[11px] text-slate-400">Stainless Steel Bottle 750ml</div>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #101 (Downtown Flagship)
                  <span className="block text-[10px] text-slate-500 font-mono">Excess: +120 units</span>
                </td>
                <td className="py-3 px-3 text-slate-300">
                  Store #103 (Airport Plaza)
                  <span className="block text-[10px] text-amber-400 font-mono">Deficit: -18 units</span>
                </td>
                <td className="py-3 px-3 text-right font-mono text-slate-100 font-bold">20 units</td>
                <td className="py-3 px-3 text-center">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-400">
                    Medium
                  </span>
                </td>
                <td className="py-3 px-3 text-center">
                  <button
                    type="button"
                    disabled
                    className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 text-slate-500 border border-slate-700/60 cursor-not-allowed"
                  >
                    Simulate Approval
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
