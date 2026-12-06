/**
 * analytics.ts — typed client for the ShelfMind sales analytics API
 * (`/api/v1/analytics/sales/*`) and the master-data endpoints the
 * analytics filters need.
 *
 * Types mirror backend/app/analytics/schemas.py and backend/app/schemas.py.
 * Every analytics response carries a `scope` describing exactly which data
 * it was computed from, including whether that data is synthetic.
 */
import { getApiBaseUrl } from "./api";

export type DataSource = "none" | "synthetic" | "real" | "mixed";

export interface DataScope {
  start: string;
  end: string;
  days: number;
  store_codes: string[];
  skus: string[];
  category: string | null;
  records: number;
  synthetic_records: number;
  real_records: number;
  unknown_source_records: number;
  data_source: DataSource;
}

export interface PeriodTotals {
  start: string;
  end: string;
  units: number;
  revenue: number;
  records: number;
  active_skus: number;
  active_stores: number;
  days_with_data: number;
  avg_daily_units: number;
  promo_unit_share: number | null;
}

export interface SalesSummary {
  scope: DataScope;
  current: PeriodTotals;
  previous: PeriodTotals;
  units_change_pct: number | null;
  revenue_change_pct: number | null;
}

export type Granularity = "day" | "week" | "month";

export interface TimeseriesPoint {
  period_start: string;
  period_end: string;
  days_in_period: number;
  days_with_data: number;
  is_partial: boolean;
  units: number | null;
  revenue: number | null;
  promo_units: number | null;
  avg_daily_units: number | null;
  sma: number | null;
  ema: number | null;
}

export interface SalesTimeseries {
  scope: DataScope;
  granularity: Granularity;
  ma_window: number;
  points: TimeseriesPoint[];
}

export interface ProductPerformance {
  rank: number;
  sku: string;
  name: string;
  category: string | null;
  units: number;
  revenue: number;
  unit_share: number;
  revenue_share: number;
  days_with_sales: number;
  days_observed: number;
  avg_daily_units: number;
  first_sale: string | null;
  last_sale: string | null;
  abc_class: string;
  cumulative_share: number;
  velocity_class: string;
  cv: number | null;
  xyz_class: string | null;
  trend_direction: string;
  trend_pct_per_30_days: number | null;
}

export interface AbcClassSummary {
  abc_class: string;
  skus: number;
  sku_share: number;
  value_share: number;
}

export interface ProductPerformanceReport {
  scope: DataScope;
  abc_metric: "revenue" | "units";
  a_threshold: number;
  b_threshold: number;
  velocity_fast_min: number | null;
  velocity_slow_max: number | null;
  abc_summary: AbcClassSummary[];
  total: number;
  limit: number;
  offset: number;
  items: ProductPerformance[];
}

export interface GroupPerformance {
  key: string;
  name: string;
  units: number;
  revenue: number;
  unit_share: number;
  revenue_share: number;
  avg_daily_units: number;
  skus_sold: number;
  records: number;
}

export interface GroupPerformanceReport {
  scope: DataScope;
  group_by: "store" | "category";
  items: GroupPerformance[];
}

export interface SeasonalIndex {
  key: number;
  label: string;
  days_observed: number;
  avg_daily_units: number | null;
  index: number | null;
}

export interface PromoEffect {
  promo_records: number;
  non_promo_records: number;
  avg_units_promo: number | null;
  avg_units_non_promo: number | null;
  uplift_ratio: number | null;
  note: string;
}

export interface SeasonalityReport {
  scope: DataScope;
  overall_avg_daily_units: number | null;
  weekday: SeasonalIndex[];
  month: SeasonalIndex[];
  month_coverage_note: string;
  promotion: PromoEffect;
}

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

export interface StoreOption {
  code: string;
  name: string;
}

export interface CategoryOption {
  id: number;
  name: string;
  products: number;
}

/** Filters shared by every analytics endpoint. */
export interface AnalyticsFilters {
  start?: string;
  end?: string;
  stores?: string[];
  category?: string;
}

type ParamValue = string | number | string[] | undefined | null;

/** Error carrying the HTTP status and the API's `detail` message. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function buildUrl(base: string, path: string, params: Record<string, ParamValue>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      for (const v of value) search.append(key, v);
    } else {
      search.append(key, String(value));
    }
  }
  const query = search.toString();
  return `${base.replace(/\/+$/, "")}${path}${query ? `?${query}` : ""}`;
}

/** GET a JSON resource from the configured backend. */
export async function apiGet<T>(
  path: string,
  params: Record<string, ParamValue> = {},
  signal?: AbortSignal,
): Promise<T> {
  const base = getApiBaseUrl();
  if (base === null) {
    throw new ApiError("No backend configured (demo mode).", null);
  }
  let res: Response;
  try {
    res = await fetch(buildUrl(base, path, params), {
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError("The analytics API could not be reached.", null);
  }
  if (!res.ok) {
    let detail = `Request failed with status ${res.status}.`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    throw new ApiError(detail, res.status);
  }
  return (await res.json()) as T;
}

function filterParams(f: AnalyticsFilters): Record<string, ParamValue> {
  return { start: f.start, end: f.end, store: f.stores, category: f.category };
}

/** Most SKUs loaded per request; the report says how many exist in total. */
export const PRODUCT_LIMIT = 200;

export interface SalesAnalyticsBundle {
  summary: SalesSummary;
  timeseries: SalesTimeseries;
  products: ProductPerformanceReport;
  stores: GroupPerformanceReport;
  categories: GroupPerformanceReport;
  seasonality: SeasonalityReport;
}

/** Fetch everything the Sales Analytics view shows, in parallel. */
export async function fetchSalesAnalytics(
  filters: AnalyticsFilters,
  granularity: Granularity,
  signal?: AbortSignal,
): Promise<SalesAnalyticsBundle> {
  const p = filterParams(filters);
  const base = "/api/v1/analytics/sales";
  const [summary, timeseries, products, stores, categories, seasonality] = await Promise.all([
    apiGet<SalesSummary>(`${base}/summary`, p, signal),
    apiGet<SalesTimeseries>(`${base}/timeseries`, { ...p, granularity, ma_window: 7 }, signal),
    apiGet<ProductPerformanceReport>(`${base}/by-product`, { ...p, sort: "rank", limit: PRODUCT_LIMIT }, signal),
    apiGet<GroupPerformanceReport>(`${base}/by-store`, p, signal),
    apiGet<GroupPerformanceReport>(`${base}/by-category`, p, signal),
    apiGet<SeasonalityReport>(`${base}/seasonality`, p, signal),
  ]);
  return { summary, timeseries, products, stores, categories, seasonality };
}

export interface FilterOptions {
  dataSummary: DataSummary;
  stores: StoreOption[];
  categories: CategoryOption[];
}

/** Fetch what the filter bar needs: data coverage, stores and categories. */
export async function fetchFilterOptions(signal?: AbortSignal): Promise<FilterOptions> {
  const [dataSummary, stores, categories] = await Promise.all([
    apiGet<DataSummary>("/api/v1/data/summary", {}, signal),
    apiGet<{ items: StoreOption[] }>("/api/v1/stores", { limit: 500 }, signal),
    apiGet<CategoryOption[]>("/api/v1/categories", {}, signal),
  ]);
  return { dataSummary, stores: stores.items, categories };
}

/** Shift an ISO date (YYYY-MM-DD) by whole days, in UTC so time zones never move it. */
export function shiftIsoDate(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = Date.UTC(y, m - 1, d) + days * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}
