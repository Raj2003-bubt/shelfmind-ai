"use client";

import React from "react";
import {
  OverviewIcon,
  AnalyticsIcon,
  ForecastIcon,
  InventoryIcon,
  TransfersIcon,
  UploadIcon,
  XIcon,
} from "./Icons";
import { isDemoMode } from "../lib/api";

export type TabKey =
  | "overview"
  | "analytics"
  | "forecasting"
  | "inventory"
  | "transfers"
  | "data";

export const TAB_KEYS: TabKey[] = ["overview", "analytics", "forecasting", "inventory", "transfers", "data"];

interface SidebarProps {
  currentTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  key: TabKey;
  label: string;
  badge?: string;
  icon: (props: { className?: string }) => React.JSX.Element;
}

const navItems: NavItem[] = [
  {
    key: "overview",
    label: "Overview",
    icon: OverviewIcon,
  },
  {
    key: "analytics",
    label: "Sales Analytics",
    // Live when a backend is configured; static illustration otherwise.
    badge: isDemoMode() ? "Demo" : "Live API",
    icon: AnalyticsIcon,
  },
  {
    key: "forecasting",
    label: "Demand Forecasting",
    badge: isDemoMode() ? "Demo" : "Live API",
    icon: ForecastIcon,
  },
  {
    key: "inventory",
    label: "Inventory Health",
    badge: isDemoMode() ? "Demo" : "Live API",
    icon: InventoryIcon,
  },
  {
    key: "transfers",
    label: "Stock Transfers",
    badge: isDemoMode() ? "Demo" : "Live API",
    icon: TransfersIcon,
  },
  {
    key: "data",
    label: "Data Import",
    badge: isDemoMode() ? "API only" : undefined,
    icon: UploadIcon,
  },
];

export function Sidebar({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
}: SidebarProps) {
  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          role="button"
          tabIndex={0}
          aria-label="Close mobile menu"
          onClick={onCloseMobile}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") onCloseMobile();
          }}
          className="fixed inset-0 z-40 bg-slate-950/80 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 flex flex-col bg-slate-900 border-r border-slate-800 transition-transform duration-300 ease-in-out lg:static lg:translate-x-0 ${
          isOpenMobile ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand Header */}
        <div className="flex items-center justify-between h-18 px-6 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-sky-400 flex items-center justify-center shadow-lg shadow-indigo-500/20 text-white font-black text-xl tracking-wider">
              SM
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-100 text-base tracking-tight">
                  ShelfMind
                </span>
                <span className="text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/30">
                  AI
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Retail Intelligence Platform
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Phase Pill */}
        <div className="px-5 py-3 border-b border-slate-800/60 bg-slate-950/40">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 font-medium">{isDemoMode() ? "Demo build" : "Connected"}</span>
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              v1.0.0
            </span>
          </div>
        </div>

        {/* Navigation List */}
        <nav className="flex-1 px-4 py-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Platform Modules
          </div>
          {navItems.map((item) => {
            const isActive = currentTab === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  onSelectTab(item.key);
                  onCloseMobile();
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? "bg-indigo-600/15 text-indigo-300 border border-indigo-500/30 shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 border border-transparent"
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-5 h-5 transition-colors ${
                      isActive ? "text-indigo-400" : "text-slate-500"
                    }`}
                  />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      isActive
                        ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                        : "bg-slate-800 text-slate-400 border border-slate-700/60"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer / Environment Disclaimer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60">
          <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800">
            <div className="flex items-center gap-2 mb-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span className="text-[11px] font-semibold text-slate-300">
                {isDemoMode() ? "Synthetic Preview Mode" : "Development Backend"}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {isDemoMode()
                ? "No backend, POS feed, database or inference model is attached. All figures are static illustrations."
                : "Every tab reads the configured API and labels results with their data source (synthetic or imported)."}
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}
