/**
 * operations.ts — typed clients for transfers, the overview, imports and sign-in.
 * Types mirror backend/app/transfers/service.py, app/routers/overview.py,
 * app/schemas.py (imports) and app/routers/auth.py.
 */
import type { DataSource } from "./analytics";
import type { Page } from "./forecast";
import type { InventoryPlan, PlanItem } from "./inventory";
import { getApiBaseUrl } from "./api";
import { apiGet, apiPost, apiUpload } from "./http";

/* --- Transfers --- */

export interface Transfer {
  sku: string;
  product_name: string;
  from_store: string;
  from_store_name: string;
  to_store: string;
  to_store_name: string;
  units: number;
  value: number | null;
  same_region: boolean;
  receiver_status: string;
  receiver_on_hand: number | null;
  receiver_days_of_cover: number | null;
  receiver_days_of_cover_after: number | null;
  receiver_remaining_order: number;
  donor_on_hand: number | null;
  donor_order_up_to: number;
  donor_status: string;
}

export interface TransferSummary {
  transfers: number;
  units: number;
  value: number | null;
  skus: number;
  receivers: number;
  urgent_receivers: number;
  urgent_resolved: number;
  stockouts_covered: number;
  purchase_units_before: number;
  purchase_units_after: number;
  same_region_share: number | null;
}

export interface TransferPlan {
  plan_id: number;
  forecast_run_id: number;
  as_of: string;
  data_source: DataSource;
  inventory_data_source: DataSource;
  min_units: number;
  summary: TransferSummary;
  by_route: { from_store: string; to_store: string; transfers: number; units: number; value: number | null }[];
  transfers: Transfer[];
  notes: string[];
}

export function fetchTransfers(
  params: { plan_id?: number; min_units: number; store?: string },
  signal?: AbortSignal,
): Promise<TransferPlan> {
  return apiGet("/api/v1/transfers", params, signal);
}

/** Direct download link for the suggested transfers as CSV (public read endpoint). */
export function transfersCsvUrl(params: { plan_id?: number; min_units: number; store?: string }): string | null {
  const base = getApiBaseUrl();
  if (base === null) return null;
  const q = new URLSearchParams({ min_units: String(params.min_units) });
  if (params.plan_id !== undefined) q.set("plan_id", String(params.plan_id));
  if (params.store) q.set("store", params.store);
  return `${base.replace(/\/+$/, "")}/api/v1/transfers/export.csv?${q}`;
}

/* --- Overview --- */

export interface DataSummary {
  stores: number;
  suppliers: number;
  categories: number;
  products: number;
  sales_records: number;
  inventory_snapshots: number;
  sales_date_min: string | null;
  sales_date_max: string | null;
  contains_synthetic_data: boolean;
  contains_real_data: boolean;
}

export interface Overview {
  data: DataSummary;
  forecast: {
    run_id: number;
    horizon_days: number;
    forecast_start: string | null;
    forecast_end: string | null;
    series_count: number;
    data_source: DataSource;
    forecast_avg_daily_units: number | null;
    history_avg_daily_units_28: number | null;
    best_model: string | null;
    best_wape: number | null;
    selected_wape: number | null;
    interval_coverage: number | null;
  } | null;
  inventory: InventoryPlan | null;
  transfers: TransferSummary | null;
  watchlist: PlanItem[];
}

export function fetchOverview(signal?: AbortSignal): Promise<Overview> {
  return apiGet("/api/v1/overview", {}, signal);
}

/* --- Imports --- */

export const ENTITIES = ["stores", "suppliers", "products", "sales", "inventory"] as const;
export type Entity = (typeof ENTITIES)[number];

export interface ImportBatch {
  id: number;
  entity_type: string;
  file_name: string;
  file_size_bytes: number;
  status: "completed" | "completed_with_errors" | "failed" | string;
  duplicate_policy: string;
  is_synthetic: boolean;
  rows_total: number;
  rows_inserted: number;
  rows_updated: number;
  rows_skipped_existing: number;
  rows_duplicate_in_file: number;
  rows_rejected: number;
  message: string | null;
  started_at: string;
}

export interface ImportBatchDetail extends ImportBatch {
  error_count: number;
  errors_preview: { row_number: number; column: string | null; error_code: string; message: string; raw_value: string | null }[];
}

export interface EntityColumns {
  entity: string;
  required: string[];
  optional: string[];
  natural_key: string[];
}

export function listImports(limit: number, signal?: AbortSignal): Promise<Page<ImportBatch>> {
  return apiGet("/api/v1/imports", { limit }, signal);
}

export function fetchEntities(signal?: AbortSignal): Promise<EntityColumns[]> {
  return apiGet("/api/v1/imports/entities", {}, signal);
}

export function uploadImport(
  entity: Entity,
  file: File,
  options: { duplicate_policy: "skip" | "update"; is_synthetic: boolean },
): Promise<ImportBatchDetail> {
  const form = new FormData();
  form.append("file", file);
  return apiUpload(`/api/v1/imports/${entity}`, { duplicate_policy: options.duplicate_policy, is_synthetic: String(options.is_synthetic) }, form);
}

/* --- Auth --- */

export interface TokenResponse {
  access_token: string;
  expires_in: number;
  user: { username: string; role: string };
}

export function fetchAuthConfig(signal?: AbortSignal): Promise<{ auth_enabled: boolean }> {
  return apiGet("/api/v1/auth/config", {}, signal);
}

export function login(username: string, password: string): Promise<TokenResponse> {
  return apiPost("/api/v1/auth/login", { username, password });
}
