"use client";

import React, { useEffect, useState } from "react";
import { DownloadIcon, ForecastIcon, RefreshIcon } from "../Icons";
import type { DataSource, StoreOption } from "../../lib/analytics";
import { actionError, apiGet } from "../../lib/http";
import {
  type ForecastRun,
  type ForecastRunDetail,
  type ForecastSeries,
  type ForecastSeriesDetail,
  type ForecastTotals,
  type LeaderboardRow,
  type Page,
  type SeriesSort,
  createRun,
  fetchRun,
  fetchSeriesDetail,
  forecastCsvUrl,
  listRuns,
  listSeries,
} from "../../lib/forecast";
import { DataSourceBadge, Kpi, Notice, Panel, SELECT_CLS, Segmented, StatusCard } from "../analytics/ui";
import { fmtDate, fmtDec, fmtInt, fmtPctChange, fmtShare } from "../analytics/format";
import { ForecastChart } from "./ForecastChart";
import { toast } from "../../lib/toast";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

const HORIZONS = [14, 28, 56, 90] as const;
const PAGE_SIZE = 20;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : "Unexpected error.";
}

function pctChange(now: number | null, before: number | null): number | null {
  if (now === null || before === null || before === 0) return null;
  return ((now - before) / before) * 100;
}

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return `${fmtDate(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */

function SourceNotice({ source, run }: { source: DataSource; run: ForecastRun }) {
  if (source === "synthetic") {
    return (
      <Notice title="TRAINED ON SYNTHETIC DATA" tone="amber">
        <p>
          These forecasts and accuracy figures come from real models trained on generated sample data (
          {fmtInt(run.synthetic_records)} records). They show how the methods behave on that dataset, not how your
          business will sell. Do not use them for ordering decisions.
        </p>
      </Notice>
    );
  }
  if (source === "mixed") {
    return (
      <Notice title="TRAINED ON MIXED DATA" tone="rose">
        <p>
          The training history mixes {fmtInt(run.real_records)} imported records with{" "}
          {fmtInt(run.synthetic_records)} synthetic records. Remove the synthetic rows before relying on these
          forecasts.
        </p>
      </Notice>
    );
  }
  return null;
}

function Leaderboard({ rows }: { rows: LeaderboardRow[] }) {
  const best = rows.reduce<LeaderboardRow | null>(
    (b, r) => (r.wape !== null && (b === null || (b.wape !== null && r.wape < b.wape)) ? r : b),
    null,
  );
  return (
    <div className="overflow-x-auto -mx-1">
      <table className="w-full min-w-[640px] text-xs">
        <thead>
          <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
            <th className="py-2 px-1 font-semibold">Model</th>
            <th className="py-2 px-1 font-semibold text-right" title="Sum of absolute errors ÷ sum of actual units">
              WAPE
            </th>
            <th className="py-2 px-1 font-semibold text-right" title="Negative = under-forecast">
              Bias
            </th>
            <th className="py-2 px-1 font-semibold text-right" title="Median over series of MAE ÷ seasonal-naive MAE">
              MASE
            </th>
            <th className="py-2 px-1 font-semibold text-right" title="1 − WAPE ÷ WAPE of seasonal naive">
              Skill vs seasonal naive
            </th>
            <th className="py-2 px-1 font-semibold text-right">Chosen for</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.model} className="border-b border-slate-800/60">
              <td className="py-2 px-1 text-slate-200">
                {r.name}
                {best?.model === r.model && (
                  <span className="ml-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300">
                    lowest WAPE
                  </span>
                )}
              </td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtShare(r.wape)}</td>
              <td
                className={`py-2 px-1 text-right tabular-nums ${
                  r.bias === null ? "text-slate-500" : r.bias < 0 ? "text-amber-300" : "text-sky-300"
                }`}
              >
                {r.bias === null ? "—" : fmtPctChange(r.bias * 100)}
              </td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtDec(r.mase_median, 2)}</td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">
                {r.skill_vs_seasonal_naive === null ? "—" : fmtPctChange(r.skill_vs_seasonal_naive * 100)}
              </td>
              <td className="py-2 px-1 text-right tabular-nums text-slate-300">{r.series_selected} series</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SeriesDetailView({ detail, onClose }: { detail: ForecastSeriesDetail; onClose: () => void }) {
  const s = detail.series;
  const level = detail.interval_level ? `${Math.round(detail.interval_level * 100)}% interval` : "interval";
  return (
    <Panel
      title={`${s.sku} · ${s.product_name} — ${s.store_code} ${s.store_name}`}
      subtitle={`Model used: ${detail.scores.find((x) => x.selected)?.name ?? s.selected_model}${
        s.selection_reason === "insufficient_history" ? " (too little history to backtest)" : " (lowest backtest MAE)"
      }${s.intermittent ? " · intermittent demand" : ""}`}
      aside={
        <button
          type="button"
          onClick={onClose}
          className="self-start px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800"
        >
          Close
        </button>
      }
    >
      <ForecastChart
        history={detail.history}
        forecast={detail.forecast.map((p) => ({ date: p.date, value: p.forecast, lower: p.lower, upper: p.upper }))}
        intervalLabel={`${level} (empirical, from backtest errors)`}
        ariaLabel={`Recorded and forecast units for ${s.sku} at ${s.store_code}`}
      />
      {!s.has_interval && (
        <p className="text-[11px] text-slate-500">No interval: too few backtest errors for this series.</p>
      )}
      <div className="overflow-x-auto -mx-1">
        <table className="w-full min-w-[560px] text-xs">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
              <th className="py-2 px-1 font-semibold">Model (backtest on this series)</th>
              <th className="py-2 px-1 font-semibold text-right">MAE</th>
              <th className="py-2 px-1 font-semibold text-right">WAPE</th>
              <th className="py-2 px-1 font-semibold text-right">Bias</th>
              <th className="py-2 px-1 font-semibold text-right">MASE</th>
              <th className="py-2 px-1 font-semibold text-right">Days</th>
            </tr>
          </thead>
          <tbody>
            {detail.scores.map((sc) => (
              <tr key={sc.model} className={`border-b border-slate-800/60 ${sc.selected ? "bg-indigo-500/10" : ""}`}>
                <td className="py-2 px-1 text-slate-200">
                  {sc.name}
                  {sc.selected && <span className="ml-2 text-[10px] font-bold text-indigo-300">USED</span>}
                </td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtDec(sc.mae, 2)}</td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtShare(sc.wape)}</td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-300">
                  {sc.bias === null ? "—" : fmtPctChange(sc.bias * 100)}
                </td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtDec(sc.mase, 2)}</td>
                <td className="py-2 px-1 text-right tabular-nums text-slate-500">{sc.n_points}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Container                                                           */
/* ------------------------------------------------------------------ */

/** Demand forecasting backed by the ShelfMind API (only rendered when a backend is configured). */
export function LiveDemandForecasting() {
  // Run list (and stores for the series filter)
  const [listReload, setListReload] = useState(0);
  const [runList, setRunList] = useState<Loaded<{ runs: Page<ForecastRun>; stores: StoreOption[] }> | null>(null);
  const [chosenRunId, setChosenRunId] = useState<number | null>(null);

  // New run
  const [horizon, setHorizon] = useState<number>(28);
  const [running, setRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);

  // Selected run
  const [runReload, setRunReload] = useState(0);
  const [runData, setRunData] = useState<Loaded<{ run: ForecastRunDetail; totals: ForecastTotals }> | null>(null);

  // Series table
  const [store, setStore] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SeriesSort>("forecast");
  const [offset, setOffset] = useState(0);
  const [seriesPage, setSeriesPage] = useState<Loaded<Page<ForecastSeries>> | null>(null);

  // Series detail
  const [seriesId, setSeriesId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Loaded<ForecastSeriesDetail> | null>(null);

  const listKey = String(listReload);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      listRuns(10, controller.signal),
      apiGet<{ items: StoreOption[] }>("/api/v1/stores", { limit: 500 }, controller.signal),
    ])
      .then(([runs, stores]) => setRunList({ key: listKey, data: { runs, stores: stores.items } }))
      .catch((err) => {
        if (!controller.signal.aborted) setRunList({ key: listKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [listKey]);

  const list = runList && runList.key === listKey && "data" in runList ? runList.data : null;
  const runId = chosenRunId ?? list?.runs.items[0]?.id ?? null;

  const runKey = `${runId}:${runReload}`;
  useEffect(() => {
    if (runId === null) return;
    const controller = new AbortController();
    fetchRun(runId, controller.signal)
      .then((data) => setRunData({ key: runKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setRunData({ key: runKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [runKey, runId]);

  const seriesKey = JSON.stringify({ runId, store, search, sort, offset, runReload });
  useEffect(() => {
    if (runId === null) return;
    const controller = new AbortController();
    listSeries(
      runId,
      { store: store || undefined, search: search || undefined, sort, limit: PAGE_SIZE, offset },
      controller.signal,
    )
      .then((data) => setSeriesPage({ key: seriesKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setSeriesPage({ key: seriesKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [seriesKey, runId, store, search, sort, offset]);

  const detailKey = `${runId}:${seriesId}`;
  useEffect(() => {
    if (runId === null || seriesId === null) return;
    const controller = new AbortController();
    fetchSeriesDetail(runId, seriesId, controller.signal)
      .then((data) => setDetail({ key: detailKey, data }))
      .catch((err) => {
        if (!controller.signal.aborted) setDetail({ key: detailKey, error: errorText(err) });
      });
    return () => controller.abort();
  }, [detailKey, runId, seriesId]);

  function selectRun(id: number) {
    setChosenRunId(id);
    setSeriesId(null);
    setOffset(0);
  }

  function startRun() {
    setRunning(true);
    setRunError(null);
    createRun({ horizon_days: horizon, backtest_folds: 3 })
      .then((run) => {
        setRunning(false);
        if (run.status !== "completed") {
          setRunError(run.message ?? `Run ${run.id} ${run.status}.`);
          return;
        }
        toast(`Forecast run #${run.id} finished`, `${run.horizon_days} days ahead for every store and product, with backtested model choice.`);
        selectRun(run.id);
        setListReload((n) => n + 1);
      })
      .catch((err) => {
        setRunning(false);
        setRunError(actionError(err));
      });
  }

  /* --- early states --- */
  if (runList === null || runList.key !== listKey) {
    return <StatusCard text="Connecting to the forecasting API…" spinning />;
  }
  if ("error" in runList) {
    return (
      <StatusCard
        text={`Could not load forecasts: ${runList.error}`}
        tone="error"
        actionLabel="Retry"
        onAction={() => setListReload((n) => n + 1)}
      />
    );
  }

  const runs = list!.runs.items;
  const loadingRun = runId !== null && (runData === null || runData.key !== runKey);
  const shown = runData && "data" in runData && runData.key === runKey ? runData.data : null;
  const runLoadError = runData && "error" in runData && runData.key === runKey ? runData.error : null;
  const seriesLoading = seriesPage === null || seriesPage.key !== seriesKey;
  const seriesData = seriesPage && "data" in seriesPage ? seriesPage.data : null;
  const seriesError = !seriesLoading && seriesPage && "error" in seriesPage ? seriesPage.error : null;
  const detailData = detail && detail.key === detailKey && "data" in detail ? detail.data : null;
  const detailError = detail && detail.key === detailKey && "error" in detail ? detail.error : null;

  const controls = (
    <div className="flex flex-wrap items-center gap-2">
      <label className="flex items-center gap-2 text-xs text-slate-400">
        Horizon
        <select
          value={horizon}
          onChange={(e) => setHorizon(Number(e.target.value))}
          disabled={running}
          className={SELECT_CLS}
        >
          {HORIZONS.map((h) => (
            <option key={h} value={h}>
              {h} days
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={startRun}
        disabled={running}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-60"
      >
        {running ? <RefreshIcon className="w-3.5 h-3.5 animate-spin" /> : <ForecastIcon className="w-3.5 h-3.5" />}
        {running ? "Training and backtesting…" : "Run new forecast"}
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                LIVE API
              </span>
              {shown && <DataSourceBadge source={shown.run.data_source} />}
            </div>
            <h2 className="font-display text-2xl text-slate-50">Demand Forecasting</h2>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Seven models are backtested on each store × SKU; the one with the lowest backtest error forecasts
              daily units, with an empirical 80% interval.
            </p>
          </div>
          {controls}
        </div>
        {running && (
          <p className="text-xs text-slate-400" role="status">
            Training every model on {runs[0] ? `${runs[0].series_count} series` : "all series"} with three backtest
            windows. This usually takes 10–15 seconds.
          </p>
        )}
        {runError && <p className="text-xs text-rose-300" role="alert">Forecast run failed: {runError}</p>}
        {runs.length > 0 && (
          <label className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            Showing run
            <select value={runId ?? ""} onChange={(e) => selectRun(Number(e.target.value))} className={SELECT_CLS}>
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  #{r.id} · {r.horizon_days} days from {r.forecast_start ? fmtDate(r.forecast_start) : "?"} ·{" "}
                  {r.series_count} series · {fmtDateTime(r.created_at)}
                </option>
              ))}
            </select>
          </label>
        )}
        {runId !== null && forecastCsvUrl(runId) && runs.some((r) => r.id === runId && r.status === "completed") && (
          <a
            href={forecastCsvUrl(runId)!}
            download
            className="inline-flex items-center gap-2 rounded-lg border border-lamp/40 px-3 py-2 text-xs font-semibold text-lamp-soft hover:bg-lamp/10"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Download forecast (CSV)
          </a>
        )}
      </div>

      {runs.length === 0 && (
        <StatusCard text="No forecast has been run yet. Choose a horizon and select “Run new forecast”." />
      )}

      {runLoadError && (
        <StatusCard
          text={`Could not load run: ${runLoadError}`}
          tone="error"
          actionLabel="Retry"
          onAction={() => setRunReload((n) => n + 1)}
        />
      )}
      {loadingRun && !shown && <StatusCard text="Loading forecast…" spinning />}

      {shown && (
        <div className={`space-y-6 transition-opacity ${loadingRun ? "opacity-50" : ""}`}>
          <SourceNotice source={shown.run.data_source} run={shown.run} />

          {/* KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Kpi
              label="Forecast units / day"
              value={fmtDec(shown.run.forecast_avg_daily_units)}
              change={pctChange(shown.run.forecast_avg_daily_units, shown.run.history_avg_daily_units_28)}
              changeLabel="vs last 28 days recorded"
            />
            <Kpi
              label={`Forecast total · ${shown.run.horizon_days} days`}
              value={fmtInt(shown.run.forecast_total_units)}
              hint={`${shown.run.forecast_start ? fmtDate(shown.run.forecast_start) : ""} – ${
                shown.run.forecast_end ? fmtDate(shown.run.forecast_end) : ""
              }`}
            />
            <Kpi
              label="Best model (lowest WAPE)"
              value={(() => {
                const rows = shown.run.leaderboard.filter((r) => r.wape !== null);
                const best = rows.sort((a, b) => (a.wape ?? 0) - (b.wape ?? 0))[0];
                return best ? `${fmtShare(best.wape)}` : "—";
              })()}
              hint={
                shown.run.leaderboard
                  .filter((r) => r.wape !== null)
                  .sort((a, b) => (a.wape ?? 0) - (b.wape ?? 0))[0]?.name ?? "No backtest"
              }
            />
            <Kpi
              label="Interval coverage"
              value={fmtShare(shown.run.interval_coverage, 0)}
              hint={`Out-of-fold, for a nominal ${fmtShare(shown.run.interval_level, 0)} interval`}
            />
          </div>

          <Panel
            title="Recorded and forecast units, all series"
            subtitle={`${shown.run.series_count} store × SKU series · history ${
              shown.run.history_start ? fmtDate(shown.run.history_start) : ""
            } – ${shown.run.history_end ? fmtDate(shown.run.history_end) : ""} · ${shown.run.backtest_folds} backtest windows`}
          >
            <ForecastChart
              history={shown.totals.history}
              forecast={shown.totals.forecast.map((p) => ({ date: p.date, value: p.units ?? 0 }))}
              ariaLabel="Recorded and forecast units per day across all series"
            />
            <p className="text-[11px] text-slate-500">{shown.totals.note}</p>
          </Panel>

          <Panel
            title="Model leaderboard"
            subtitle={`Rolling-origin backtest: ${shown.run.backtest_folds} windows of ${shown.run.horizon_days} days, pooled over series`}
          >
            <Leaderboard rows={shown.run.leaderboard} />
            {shown.run.selected_accuracy && (
              <p className="text-[11px] text-slate-500">
                Per-series chosen models together: WAPE {fmtShare(shown.run.selected_accuracy.wape)}.{" "}
                {shown.run.selected_accuracy.note}
              </p>
            )}
          </Panel>

          {/* Series table */}
          <Panel title="Forecast by store and SKU" subtitle="Select a row to see its history, forecast and model scores">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-400">
                Store
                <select
                  value={store}
                  onChange={(e) => {
                    setStore(e.target.value);
                    setOffset(0);
                  }}
                  className={SELECT_CLS}
                >
                  <option value="">All stores</option>
                  {list!.stores.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSearch(searchInput.trim());
                  setOffset(0);
                }}
              >
                <input
                  type="search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="SKU or product"
                  aria-label="Search SKU or product"
                  className={`${SELECT_CLS} w-44`}
                />
                <button type="submit" className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800">
                  Search
                </button>
              </form>
              <Segmented
                label="Sort"
                value={sort}
                onChange={(v) => {
                  setSort(v);
                  setOffset(0);
                }}
                options={[
                  { value: "forecast" as SeriesSort, label: "Largest forecast" },
                  { value: "wape" as SeriesSort, label: "Highest error" },
                  { value: "sku" as SeriesSort, label: "SKU" },
                ]}
              />
            </div>

            {seriesError && <p className="text-xs text-rose-300">Could not load series: {seriesError}</p>}
            {seriesData && (
              <div className={`space-y-3 ${seriesLoading ? "opacity-50" : ""}`}>
                <div className="overflow-x-auto -mx-1">
                  <table className="w-full min-w-[760px] text-xs">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                        <th className="py-2 px-1 font-semibold">Store</th>
                        <th className="py-2 px-1 font-semibold">SKU</th>
                        <th className="py-2 px-1 font-semibold">Product</th>
                        <th className="py-2 px-1 font-semibold">Model used</th>
                        <th className="py-2 px-1 font-semibold text-right">Last 28 d / day</th>
                        <th className="py-2 px-1 font-semibold text-right">Forecast / day</th>
                        <th className="py-2 px-1 font-semibold text-right">Forecast total</th>
                        <th className="py-2 px-1 font-semibold text-right" title="Backtest WAPE of the model used">
                          WAPE
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {seriesData.items.map((s) => {
                        const modelName = shown.run.leaderboard.find((r) => r.model === s.selected_model)?.name ?? s.selected_model;
                        return (
                          <tr
                            key={s.id}
                            onClick={() => setSeriesId(s.id)}
                            className={`border-b border-slate-800/60 cursor-pointer hover:bg-slate-800/40 ${
                              seriesId === s.id ? "bg-indigo-500/10" : ""
                            }`}
                          >
                            <td className="py-2 px-1 font-mono text-slate-300">{s.store_code}</td>
                            <td className="py-2 px-1">
                              <button
                                type="button"
                                onClick={() => setSeriesId(s.id)}
                                className="font-mono text-indigo-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded"
                              >
                                {s.sku}
                              </button>
                            </td>
                            <td className="py-2 px-1 text-slate-200">
                              <span className="block truncate max-w-[200px]" title={s.product_name}>
                                {s.product_name}
                              </span>
                            </td>
                            <td className="py-2 px-1 text-slate-300">
                              {modelName}
                              {s.intermittent && <span className="ml-1 text-[10px] text-slate-500">intermittent</span>}
                            </td>
                            <td className="py-2 px-1 text-right tabular-nums text-slate-400">{fmtDec(s.history_mean_28, 1)}</td>
                            <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtDec(s.forecast_avg_daily, 1)}</td>
                            <td className="py-2 px-1 text-right tabular-nums text-slate-200">{fmtInt(s.forecast_total)}</td>
                            <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtShare(s.wape)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    {seriesData.total === 0
                      ? "No series match."
                      : `${offset + 1}–${Math.min(offset + PAGE_SIZE, seriesData.total)} of ${seriesData.total} series`}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={offset === 0}
                      onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={offset + PAGE_SIZE >= seriesData.total}
                      onClick={() => setOffset(offset + PAGE_SIZE)}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </Panel>

          {seriesId !== null && detailError && (
            <StatusCard text={`Could not load series: ${detailError}`} tone="error" />
          )}
          {seriesId !== null && !detailData && !detailError && <StatusCard text="Loading series…" spinning />}
          {seriesId !== null && detailData && (
            <SeriesDetailView detail={detailData} onClose={() => setSeriesId(null)} />
          )}

          <Panel title="How to read these forecasts">
            <ul className="list-disc pl-5 space-y-1 text-xs text-slate-400">
              {shown.run.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
              <li>Methodology and formulas: docs/forecasting-methodology.md.</li>
            </ul>
          </Panel>
        </div>
      )}
    </div>
  );
}
