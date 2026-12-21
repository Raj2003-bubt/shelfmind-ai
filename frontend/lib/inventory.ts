/**
 * inventory.ts — typed client for the inventory optimisation API (`/api/v1/inventory/*`).
 * Types mirror backend/app/inventory/schemas.py.
 */
import type { DataSource } from "./analytics";
import type { Page } from "./forecast";
import { getApiBaseUrl } from "./api";
import { apiGet, apiPost } from "./http";

export type ItemStatus =
  | "stockout"
  | "below_reorder_point"
  | "order_due"
  | "healthy"
  | "overstock"
  | "no_demand"
  | "no_snapshot";

/** Most urgent first, as the API sorts them. */
export const STATUS_ORDER: ItemStatus[] = [
  "stockout",
  "below_reorder_point",
  "order_due",
  "healthy",
  "overstock",
  "no_demand",
  "no_snapshot",
];

export interface ServiceLevels {
  A: number;
  B: number;
  C: number;
}

export interface PlanParams {
  service_levels: ServiceLevels;
  review_period_days: number;
  excess_days: number;
  default_lead_time_days: number;
  abc_window_days: number;
}

export interface InventoryPlan {
  id: number;
  created_at: string;
  forecast_run_id: number;
  params: PlanParams;
  as_of: string;
  snapshot_date_min: string | null;
  snapshot_date_max: string | null;
  data_source: DataSource;
  inventory_data_source: DataSource;
  item_count: number;
  status_counts: Record<ItemStatus, number>;
  inventory_value: number | null;
  recommended_order_units: number;
  recommended_order_value: number | null;
  excess_value: number | null;
  message: string | null;
}

export interface GroupSummary {
  key: string;
  name: string;
  items: number;
  status_counts: Record<ItemStatus, number>;
  inventory_value: number | null;
  recommended_order_units: number;
  recommended_order_value: number | null;
  excess_value: number | null;
}

export interface InventoryPlanDetail extends InventoryPlan {
  by_store: GroupSummary[];
  by_abc: GroupSummary[];
  notes: string[];
}

export interface PlanItem {
  id: number;
  store_code: string;
  store_name: string;
  sku: string;
  product_name: string;
  category: string | null;
  supplier_code: string | null;
  forecast_series_id: number | null;
  status: ItemStatus;
  flags: string[];
  abc_class: string;
  service_level: number;
  z: number;
  lead_time_days: number;
  lead_time_std_days: number;
  review_period_days: number;
  avg_daily_forecast: number;
  error_std: number;
  snapshot_date: string | null;
  snapshot_on_hand: number | null;
  sales_since_snapshot: number | null;
  on_hand: number | null;
  on_order: number;
  unit_cost: number | null;
  demand_lead_time: number;
  demand_protection: number;
  safety_stock_lead_time: number;
  safety_stock: number;
  reorder_point: number;
  order_up_to: number;
  inventory_position: number | null;
  days_of_cover: number | null;
  recommended_order_qty: number;
  recommended_order_value: number | null;
  excess_units: number;
  excess_value: number | null;
  inventory_value: number | null;
}

export type ItemSort = "urgency" | "order_value" | "excess_value" | "days_of_cover" | "sku";

export interface PlanRequest {
  forecast_run_id?: number;
  review_period_days?: number;
}

const BASE = "/api/v1/inventory";

export function listPlans(limit: number, signal?: AbortSignal): Promise<Page<InventoryPlan>> {
  return apiGet(`${BASE}/plans`, { limit }, signal);
}

export function fetchPlan(id: number, signal?: AbortSignal): Promise<InventoryPlanDetail> {
  return apiGet(`${BASE}/plans/${id}`, {}, signal);
}

export function listItems(
  planId: number,
  params: { status?: ItemStatus[]; store?: string; search?: string; sort: ItemSort; limit: number; offset: number },
  signal?: AbortSignal,
): Promise<Page<PlanItem>> {
  return apiGet(`${BASE}/plans/${planId}/items`, params, signal);
}

export function fetchItem(planId: number, itemId: number, signal?: AbortSignal): Promise<PlanItem> {
  return apiGet(`${BASE}/plans/${planId}/items/${itemId}`, {}, signal);
}

export function createPlan(body: PlanRequest): Promise<InventoryPlanDetail> {
  return apiPost(`${BASE}/plans`, body);
}

/** Plan figures and what-if figures for one item (GET .../what-if; nothing is saved). */
export interface PolicyFigures {
  service_level: number;
  lead_time_days: number;
  lead_time_std_days: number;
  review_period_days: number;
  avg_daily_forecast: number;
  error_std: number;
  safety_stock_lead_time: number;
  safety_stock: number;
  reorder_point: number;
  order_up_to: number;
  recommended_order_qty: number;
  recommended_order_value: number | null;
  days_of_cover: number | null;
  status: ItemStatus;
}

export interface WhatIf {
  item_id: number;
  plan: PolicyFigures;
  what_if: PolicyFigures;
  flags: string[];
}

export interface WhatIfInputs {
  service_level: number;
  lead_time_days: number;
  lead_time_std_days: number;
  review_period_days: number;
}

export function fetchWhatIf(planId: number, itemId: number, inputs: WhatIfInputs, signal?: AbortSignal): Promise<WhatIf> {
  return apiGet(`${BASE}/plans/${planId}/items/${itemId}/what-if`, { ...inputs }, signal);
}

/** Direct download link for a plan's order list (public read endpoint). */
export function ordersCsvUrl(planId: number): string | null {
  const base = getApiBaseUrl();
  return base === null ? null : `${base.replace(/\/+$/, "")}${BASE}/plans/${planId}/orders.csv`;
}
