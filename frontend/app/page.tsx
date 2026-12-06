"use client";

import React, { useState } from "react";
import { Header } from "../components/Header";
import { Sidebar, TabKey } from "../components/Sidebar";
import { OverviewSection } from "../components/OverviewSection";
import { SalesAnalyticsSection } from "../components/SalesAnalyticsSection";
import { DemandForecastingSection } from "../components/DemandForecastingSection";
import { InventoryHealthSection } from "../components/InventoryHealthSection";
import { StockTransfersSection } from "../components/StockTransfersSection";
import { isDemoMode } from "../lib/api";

export default function DashboardPage() {
  const [currentTab, setCurrentTab] = useState<TabKey>("overview");
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100 font-sans antialiased">
      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => setCurrentTab(tab)}
        isOpenMobile={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          currentTab={currentTab}
          onOpenMobile={() => setIsMobileOpen(true)}
        />

        {/* Dynamic Section Container */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {currentTab === "overview" && (
            <OverviewSection onNavigate={(tab) => setCurrentTab(tab)} />
          )}
          {currentTab === "analytics" && <SalesAnalyticsSection />}
          {currentTab === "forecasting" && <DemandForecastingSection />}
          {currentTab === "inventory" && <InventoryHealthSection />}
          {currentTab === "transfers" && <StockTransfersSection />}
        </main>

        {/* Global Footer */}
        <footer className="mt-auto border-t border-slate-800/80 bg-slate-900/40 px-6 py-4 text-center text-xs text-slate-500">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2 max-w-7xl mx-auto">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-400">ShelfMind AI</span>
              <span>&bull;</span>
              <span>Monorepo Foundation (FastAPI + Next.js App Router)</span>
            </div>
            <div className="text-[11px] text-slate-500">
              {isDemoMode()
                ? "Demo mode • No backend connected; all figures are static synthetic illustrations"
                : "Prototype • Sales analytics, forecasting and inventory plans from the configured API; stock transfers not yet implemented"}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
