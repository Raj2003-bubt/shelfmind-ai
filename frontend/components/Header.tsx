"use client";

import React, { useEffect, useState, useCallback } from "react";
import { MenuIcon, RefreshIcon, ServerIcon } from "./Icons";
import { TabKey } from "./Sidebar";
import { getApiBaseUrl, isDemoMode } from "../lib/api";
import { SignIn } from "./auth/SignIn";
import { AlertsBell } from "./AlertsBell";
import { CommandPalette } from "./CommandPalette";

interface HeaderProps {
  currentTab: TabKey;
  onOpenMobile: () => void;
  onSelectTab: (tab: TabKey) => void;
}

const tabTitles: Record<TabKey, { title: string; subtitle: string }> = {
  overview: {
    title: "Executive Overview",
    subtitle:
      "Forecast, stock health, stockout watchlist and transfers at a glance",
  },
  analytics: {
    title: "Sales & Velocity Analytics",
    subtitle:
      "Historical SKU throughput, categorical trends, and demand variance benchmarks",
  },
  forecasting: {
    title: "Demand Forecasting Engine",
    subtitle:
      "Backtested store × SKU forecasts, model leaderboard, and prediction intervals",
  },
  inventory: {
    title: "Inventory Health & Safety Stock",
    subtitle:
      "Safety stock, reorder points, order quantities and days of cover per store × SKU",
  },
  transfers: {
    title: "Inter-Store Stock Transfers",
    subtitle:
      "Surplus stock moved to stores that are out of stock or below their reorder point",
  },
  data: {
    title: "Data Import",
    subtitle: "Upload sales, stock, product, supplier and store files; review import history",
  },
};

/**
 * Backend connection status.
 * - "demo"      → No NEXT_PUBLIC_API_URL configured; never attempt a fetch.
 * - "checking"  → Fetch in progress.
 * - "connected" → Health endpoint responded 200 OK.
 * - "offline"   → Fetch failed or non-200 response.
 */
type BackendStatus = "demo" | "checking" | "connected" | "offline";

export function Header({ currentTab, onOpenMobile, onSelectTab }: HeaderProps) {
  const apiBase = getApiBaseUrl();

  const [backendStatus, setBackendStatus] = useState<BackendStatus>(
    apiBase === null ? "demo" : "checking"
  );
  const [backendProject, setBackendProject] = useState<string>("");

  const queryBackend = useCallback(async () => {
    if (apiBase === null) {
      setBackendStatus("demo");
      return;
    }
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch(`${apiBase}/health`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        setBackendStatus("connected");
        setBackendProject(data.project || "ShelfMind AI");
      } else {
        setBackendStatus("offline");
      }
    } catch {
      setBackendStatus("offline");
    }
  }, [apiBase]);

  const handleManualRefresh = () => {
    if (apiBase === null) return; // no-op in demo mode
    setBackendStatus("checking");
    queryBackend();
  };

  useEffect(() => {
    // If no backend URL is configured, the initial state is already "demo" — skip fetch.
    if (apiBase === null) return;

    let active = true;

    // Fetch inline using promise chains (not calling the useCallback) so the
    // react-hooks/set-state-in-effect rule is satisfied — setState is called
    // inside the .then() callback, not synchronously in the effect body.
    fetch(`${apiBase}/health`, { headers: { Accept: "application/json" } })
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          return res.json().then((data) => {
            if (active) {
              setBackendStatus("connected");
              setBackendProject(data.project || "ShelfMind AI");
            }
          });
        } else {
          if (active) setBackendStatus("offline");
        }
      })
      .catch(() => {
        if (active) setBackendStatus("offline");
      });

    return () => {
      active = false;
    };
  }, [apiBase]);

  const meta = tabTitles[currentTab];

  return (
    <header className="sticky top-0 z-30 flex flex-col border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
      <div className="flex items-center justify-between min-h-[4rem] px-4 sm:px-6 py-2 gap-3">
        {/* Left: Mobile trigger & Section Title */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobile}
            className="flex-shrink-0 p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
            aria-label="Open navigation menu"
          >
            <MenuIcon className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-base font-bold text-slate-100 tracking-tight truncate">
              {meta.title}
            </h1>
            {/* Subtitle hidden on small/medium screens to prevent overlap */}
            <p className="text-xs text-slate-400 hidden xl:block truncate max-w-sm 2xl:max-w-lg">
              {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Right: Store Selector (planned), Backend Status, Environment Badge, Avatar */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Store Selector — clearly labelled as planned/non-functional.
              Hidden on Sales Analytics and Demand Forecasting, which have their own store filters. */}
          <div
            className={`${
              isDemoMode() && currentTab === "overview" ? "hidden lg:flex" : "hidden"
            } items-center gap-1.5`}
            title="Store-level filtering will be enabled when live POS data is integrated"
          >
            <label htmlFor="store-select" className="sr-only">
              Filter by Store (planned feature — no data filtering in prototype)
            </label>
            <select
              id="store-select"
              defaultValue="all"
              disabled
              aria-disabled="true"
              className="bg-slate-800/60 border border-slate-700/60 rounded-lg px-2.5 py-1.5 text-xs text-slate-500 font-medium cursor-not-allowed opacity-70"
            >
              <option value="all">All Stores — Filter Planned</option>
              <option value="store-101">Store #101 — Flagship Downtown</option>
              <option value="store-102">Store #102 — Westside Center</option>
              <option value="store-103">Store #103 — Airport Plaza</option>
              <option value="store-104">Store #104 — Harbor Square</option>
            </select>
          </div>

          <CommandPalette onSelectTab={onSelectTab} />

          {/* Backend Status Pill */}
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={backendStatus === "demo"}
            aria-label={
              backendStatus === "demo"
                ? "Demo mode — no backend configured"
                : `Backend status: ${backendStatus}. Click to re-check.`
            }
            title={
              backendStatus === "demo"
                ? "No backend URL configured. Set NEXT_PUBLIC_API_URL in .env.local for local development."
                : `Click to re-ping backend at ${apiBase}/health (current: ${backendStatus})`
            }
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors bg-slate-800/80 border-slate-700/70 ${
              backendStatus === "demo"
                ? "cursor-default opacity-75"
                : "hover:bg-slate-800 cursor-pointer"
            }`}
          >
            <ServerIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
            <span className="hidden sm:inline text-slate-400">API:</span>

            {backendStatus === "demo" && (
              <span className="inline-flex items-center gap-1 text-slate-500 font-semibold whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />
                Demo mode
              </span>
            )}
            {backendStatus === "checking" && (
              <span className="inline-flex items-center gap-1 text-slate-400 whitespace-nowrap">
                <RefreshIcon className="w-3 h-3 animate-spin" />
                Pinging…
              </span>
            )}
            {backendStatus === "connected" && (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Live
                {backendProject && <span className="hidden sm:inline">({backendProject})</span>}
              </span>
            )}
            {backendStatus === "offline" && (
              <span className="inline-flex items-center gap-1 text-amber-400 font-semibold whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Standby
              </span>
            )}
          </button>

          {/* Demo Environment Badge — visible from 1024px+ */}
          {isDemoMode() && (
            <div className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20 whitespace-nowrap">
              DEMO ENV
            </div>
          )}

          {!isDemoMode() && <AlertsBell />}
          <SignIn />
        </div>
      </div>
    </header>
  );
}
