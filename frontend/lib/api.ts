/**
 * api.ts — Environment-aware API configuration for ShelfMind AI
 *
 * Usage:
 *   - In local development, set NEXT_PUBLIC_API_URL=http://localhost:8000 in
 *     frontend/.env.local (file is git-ignored; never commit it).
 *   - In production, omit the variable entirely. The frontend will enter
 *     "demo" mode and never attempt to contact any backend.
 *
 * Security note:
 *   NEXT_PUBLIC_API_URL is a URL only — never a secret or API key.
 *   Do NOT store tokens, passwords, or private keys in NEXT_PUBLIC_ variables.
 */

/**
 * Returns the backend base URL if one is explicitly configured,
 * or null when no backend is available (demo / deployed frontend only).
 */
export function getApiBaseUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_API_URL ?? "";
  const url = raw.trim();
  return url !== "" ? url : null;
}

/**
 * Returns true when the frontend should operate in demo mode
 * (no backend configured).
 */
export function isDemoMode(): boolean {
  return getApiBaseUrl() === null;
}
