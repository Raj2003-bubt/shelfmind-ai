/**
 * http.ts — minimal JSON client for the ShelfMind backend.
 * Only used when NEXT_PUBLIC_API_URL is configured (see lib/api.ts).
 */
import { getApiBaseUrl } from "./api";
import { getSession, setSession } from "./auth";

export type ParamValue = string | number | string[] | undefined | null;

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

/** FastAPI returns `detail` as a string, or as a list of validation errors. */
function detailMessage(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((d) => (typeof d?.msg === "string" ? d.msg : JSON.stringify(d)))
      .join("; ");
  }
  return `Request failed with status ${status}.`;
}

async function request<T>(
  method: "GET" | "POST",
  path: string,
  params: Record<string, ParamValue>,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const base = getApiBaseUrl();
  if (base === null) {
    throw new ApiError("No backend configured (demo mode).", null);
  }
  const session = getSession();
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(buildUrl(base, path, params), {
      method,
      headers: {
        Accept: "application/json",
        ...(body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(session ? { Authorization: `Bearer ${session.token}` } : {}),
      },
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ApiError("The ShelfMind API could not be reached.", null);
  }
  if (!res.ok) {
    if (res.status === 401 && session) setSession(null); // token expired or revoked
    let parsed: unknown = null;
    try {
      parsed = await res.json();
    } catch {
      // Non-JSON error body: keep the generic message.
    }
    throw new ApiError(detailMessage(parsed, res.status), res.status);
  }
  return (await res.json()) as T;
}

/** GET a JSON resource from the configured backend. */
export function apiGet<T>(path: string, params: Record<string, ParamValue> = {}, signal?: AbortSignal): Promise<T> {
  return request<T>("GET", path, params, undefined, signal);
}

/** POST a JSON body to the configured backend. */
export function apiPost<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>("POST", path, {}, body, signal);
}

/** POST a multipart form (file upload) to the configured backend. */
export function apiUpload<T>(path: string, params: Record<string, ParamValue>, form: FormData): Promise<T> {
  return request<T>("POST", path, params, form);
}

/** A friendlier message for permission errors on actions that change data. */
export function actionError(err: unknown): string {
  if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
    return `${err.message} Use “Sign in” at the top right with an analyst account.`;
  }
  return err instanceof Error ? err.message : "Unexpected error.";
}
