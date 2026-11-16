"use client";

import React, { useEffect, useState, useCallback } from "react";
import { MenuIcon, RefreshIcon, ServerIcon } from "./Icons";
import { TabKey } from "./Sidebar";

interface HeaderProps {
  currentTab: TabKey;
  onOpenMobile: () => void;
}

const tabTitles: Record<TabKey, { title: string; subtitle: string }> = {
  overview: {
    title: "Executive Overview",
    subtitle: "High-level inventory health, stockout risk distribution, and platform telemetry",
  },
  analytics: {
    title: "Sales & Velocity Analytics",
    subtitle: "Historical SKU throughput, categorical trends, and demand variance benchmarks",
  },
  forecasting: {
    title: "Demand Forecasting Engine",
    subtitle: "Multi-horizon time-series projections, confidence bounds, and ML pipeline queue",
  },
  inventory: {
    title: "Inventory Health & Safety Stock",
    subtitle: "Days of Inventory on Hand (DOI), reorder triggers, and stockout probability matrix",
  },
  transfers: {
    title: "Inter-Store Stock Transfers",
    subtitle: "Network rebalancing recommendations, transfer urgency, and freight routing optimizer",
  },
};

export function Header({ currentTab, onOpenMobile }: HeaderProps) {
  const [backendStatus, setBackendStatus] = useState<
    "checking" | "connected" | "offline"
  >("checking");
  const [backendProject, setBackendProject] = useState<string>("");
  const [selectedStore, setSelectedStore] = useState("all");

  const queryBackend = useCallback(async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2500);

      const res = await fetch("http://localhost:8000/health", {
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
  }, []);

  const handleManualRefresh = () => {
    setBackendStatus("checking");
    queryBackend();
  };

  useEffect(() => {
    let active = true;

    fetch("http://localhost:8000/health", {
      headers: { Accept: "application/json" },
    })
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
          setBackendStatus("offline");
        }
      })
      .catch(() => {
        if (active) {
          setBackendStatus("offline");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const meta = tabTitles[currentTab];

  return (
    <header className="sticky top-0 z-30 flex flex-col border-b border-slate-800 bg-slate-900/90 backdrop-blur-md">
      <div className="flex items-center justify-between h-18 px-4 sm:px-6">
        {/* Left: Mobile trigger & Section Title */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobile}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-100 hover:bg-slate-800 lg:hidden"
            aria-label="Open navigation menu"
          >
            <MenuIcon className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-slate-100 tracking-tight">
              {meta.title}
            </h1>
            <p className="text-xs text-slate-400 hidden sm:block">
              {meta.subtitle}
            </p>
          </div>
        </div>

        {/* Right: Store Selector, Backend Status, Environment Badge */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Store Selector (Demo) */}
          <div className="hidden md:flex items-center">
            <label htmlFor="store-select" className="sr-only">
              Filter by Store
            </label>
            <select
              id="store-select"
              value={selectedStore}
              onChange={(e) => setSelectedStore(e.target.value)}
              className="bg-slate-800/90 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
            >
              <option value="all">All Stores (Network View)</option>
              <option value="store-101">Store #101 — Flagship Downtown</option>
              <option value="store-102">Store #102 — Westside Center</option>
              <option value="store-103">Store #103 — Airport Plaza</option>
              <option value="store-104">Store #104 — Harbor Square</option>
            </select>
          </div>

          {/* Backend Status Pill */}
          <button
            type="button"
            onClick={handleManualRefresh}
            title={`Click to re-ping FastAPI backend at http://localhost:8000/health (Current: ${backendStatus})`}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors bg-slate-800/80 hover:bg-slate-800 border-slate-700/70"
          >
            <ServerIcon className="w-3.5 h-3.5 text-slate-400" />
            <span className="hidden sm:inline text-slate-400">Backend:</span>
            {backendStatus === "checking" && (
              <span className="inline-flex items-center gap-1 text-slate-400">
                <RefreshIcon className="w-3 h-3 animate-spin" />
                Pinging...
              </span>
            )}
            {backendStatus === "connected" && (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Live {backendProject ? `(${backendProject})` : ""}
              </span>
            )}
            {backendStatus === "offline" && (
              <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Standby (Port 8000)
              </span>
            )}
          </button>

          {/* Non-operational Pill */}
          <div className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
            <span>DEMO ENVIRONMENT</span>
          </div>

          {/* User Profile Avatar Mockup */}
          <div className="flex items-center gap-2 pl-1 sm:pl-2 border-l border-slate-800">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-500 to-sky-500 flex items-center justify-center text-xs font-bold text-white shadow-sm ring-1 ring-slate-700">
              IP
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
