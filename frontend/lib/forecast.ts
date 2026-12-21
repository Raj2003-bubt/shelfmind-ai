/**
 * forecast.ts — typed client for the demand forecasting API (`/api/v1/forecast/*`).
 * Types mirror backend/app/forecasting/schemas.py.
 */
import type { DataSource } from "./analytics";
import { getApiBaseUrl } from "./api";
import { apiGet, apiPost } from "./http";

export interface ModelInfo {
  key: string;
  name: string;
  description: string;
}

export interface ForecastRun {
  id: number;
  status: "running" | "completed" | "failed";
  created_at: string;
  finished_at: string | null;
  duration_ms: number | null;
  horizon_days: number;
  backtest_folds_requested: number;
  backtest_folds: number;
  models: string[];
  filters: { store_codes?: string[]; skus?: string[]; category?: string | null };
  history_start: string | null;
  history_end: string | null;
  forecast_start: string | null;
  forecast_end: string | null;
  records: number;
  synthetic_records: number;
  real_records: number;
  unknown_source_records: number;
  data_source: DataSource;
  series_count: number;
  interval_level: number | null;
  interval_coverage: number | null;
  gbm_trained: boolean | null;
  message: string | null;
}

export interface LeaderboardRow {
  model: string;
  name: string;
  series_evaluated: number;
  points: number;
  mae: number | null;
  rmse: number | null;
  wape: number | null;
  bias: number | null;
  mase_median: number | null;
  skill_vs_seasonal_naive: number | null;
  series_selected: number;
}

export interface ForecastRunDetail extends ForecastRun {
  leaderboard: LeaderboardRow[];
  selected_accuracy: { series_evaluated: number; wape: number | null; bias: number | null; note: string } | null;
  history_avg_daily_units_28: number | null;
  forecast_avg_daily_units: number | null;
  forecast_total_units: number | null;
  intermittent_series: number;
  series_without_interval: number;
  notes: string[];
}

export interface ForecastSeries {
  id: number;
  store_code: string;
  store_name: string;
  sku: string;
  product_name: string;
  category: string | null;
  selected_model: string;
  selection_reason: string;
  observed_days: number;
  intermittent: boolean;
  history_mean_28: number | null;
  forecast_total: number;
  forecast_avg_daily: number;
  has_interval: boolean;
  mae: number | null;
  wape: number | null;
  bias: number | null;
  mase: number | null;
}

export interface ModelScore {
  model: string;
  name: string;
  n_points: number;
  mae: number | null;
  rmse: number | null;
  wape: number | null;
  bias: number | null;
  mase: number | null;
  selected: boolean;
}

export interface DatedValue {
  date: string;
  units: number | null;
}

export interface ForecastPoint {
  date: string;
  forecast: number;
  lower: number | null;
  upper: number | null;
}

export interface ForecastSeriesDetail {
  run_id: number;
  series: ForecastSeries;
  interval_level: number | null;
  scores: ModelScore[];
  history: DatedValue[];
  forecast: ForecastPoint[];
}

export interface ForecastTotals {
  run_id: number;
  series_count: number;
  history: DatedValue[];
  forecast: DatedValue[];
  note: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ForecastRunRequest {
  horizon_days: number;
  backtest_folds: number;
}

export type SeriesSort = "forecast" | "wape" | "sku" | "store";

const BASE = "/api/v1/forecast";

export function listRuns(limit: number, signal?: AbortSignal): Promise<Page<ForecastRun>> {
  return apiGet(`${BASE}/runs`, { status: "completed", limit }, signal);
}

/** Run detail plus its totals chart data, in parallel. */
export async function fetchRun(
  id: number,
  signal?: AbortSignal,
): Promise<{ run: ForecastRunDetail; totals: ForecastTotals }> {
  const [run, totals] = await Promise.all([
    apiGet<ForecastRunDetail>(`${BASE}/runs/${id}`, {}, signal),
    apiGet<ForecastTotals>(`${BASE}/runs/${id}/totals`, { history_days: 56 }, signal),
  ]);
  return { run, totals };
}

export function listSeries(
  runId: number,
  params: { store?: string; search?: string; sort: SeriesSort; limit: number; offset: number },
  signal?: AbortSignal,
): Promise<Page<ForecastSeries>> {
  return apiGet(`${BASE}/runs/${runId}/series`, params, signal);
}

export function fetchSeriesDetail(runId: number, seriesId: number, signal?: AbortSignal): Promise<ForecastSeriesDetail> {
  return apiGet(`${BASE}/runs/${runId}/series/${seriesId}`, { history_days: 56 }, signal);
}

export function createRun(body: ForecastRunRequest): Promise<ForecastRunDetail> {
  return apiPost(`${BASE}/runs`, body);
}

/** Direct download link for a run's daily forecast per store × SKU (public read endpoint). */
export function forecastCsvUrl(runId: number): string | null {
  const base = getApiBaseUrl();
  return base === null ? null : `${base.replace(/\/+$/, "")}${BASE}/runs/${runId}/forecast.csv`;
}
