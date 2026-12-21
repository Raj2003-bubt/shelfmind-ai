"use client";

import React, { useState, useSyncExternalStore } from "react";
import { Header } from "../../components/Header";
import { Sidebar, TAB_KEYS, TabKey } from "../../components/Sidebar";
import { OverviewSection } from "../../components/OverviewSection";
import { SalesAnalyticsSection } from "../../components/SalesAnalyticsSection";
import { DemandForecastingSection } from "../../components/DemandForecastingSection";
import { InventoryHealthSection } from "../../components/InventoryHealthSection";
import { StockTransfersSection } from "../../components/StockTransfersSection";
import { DataImportSection } from "../../components/imports/DataImportSection";
import { isDemoMode } from "../../lib/api";
import { hashTab } from "../../lib/nav";
import { Toaster } from "../../components/Toaster";

/* The open tab lives in the URL hash (#inventory), so tabs can be linked and bookmarked. */
function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function tabFromHash(): TabKey {
  const key = hashTab() as TabKey;
  return TAB_KEYS.includes(key) ? key : "overview";
}

function selectTab(tab: TabKey) {
  window.location.hash = tab === "overview" ? "" : tab;
  window.scrollTo({ top: 0 });
}

export default function DashboardPage() {
  const currentTab = useSyncExternalStore(subscribeHash, tabFromHash, () => "overview" as TabKey);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100 font-sans antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={selectTab}
        isOpenMobile={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header currentTab={currentTab} onOpenMobile={() => setIsMobileOpen(true)} onSelectTab={selectTab} />

        {/* Dynamic Section Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <div key={currentTab} className="tab-enter space-y-6">
            {currentTab === "overview" && <OverviewSection onNavigate={selectTab} />}
            {currentTab === "analytics" && <SalesAnalyticsSection />}
            {currentTab === "forecasting" && <DemandForecastingSection />}
            {currentTab === "inventory" && <InventoryHealthSection />}
            {currentTab === "transfers" && <StockTransfersSection />}
            {currentTab === "data" && <DataImportSection />}
          </div>
        </main>

        {/* Global Footer */}
        <footer className="mt-auto border-t border-slate-800/80 bg-slate-900/40 px-6 py-4 text-center text-xs text-slate-500">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 max-w-7xl mx-auto">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-400">ShelfMind AI</span>
              <span>&bull;</span>
              <span>Demand forecasting &amp; inventory optimisation</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {isDemoMode()
                ? "Demo mode • No backend connected; all figures are static synthetic illustrations"
                : "Live • Every figure is computed by the ShelfMind API and labelled with its data source"}
            </div>
          </div>
        </footer>
      </div>
      <Toaster />
    </div>
  );
}
