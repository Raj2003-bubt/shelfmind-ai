/**
 * auth.ts — the signed-in session (bearer token) for the ShelfMind API.
 *
 * The token lives in sessionStorage only (cleared when the tab closes) and is
 * sent as an Authorization header; no cookies are used.
 */
import { useSyncExternalStore } from "react";

const KEY = "shelfmind.session";

export interface Session {
  token: string;
  username: string;
  role: string;
  expiresAt: number; // ms since epoch
}

const listeners = new Set<() => void>();
let cached: Session | null | undefined;

function load(): Session | null {
  if (cached !== undefined) return cached;
  if (typeof window === "undefined") return null;
  try {
    const parsed = JSON.parse(window.sessionStorage.getItem(KEY) ?? "null") as Session | null;
    cached = parsed && typeof parsed.token === "string" ? parsed : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** The current session, or null when signed out or expired. */
export function getSession(): Session | null {
  const s = load();
  return s && s.expiresAt > Date.now() ? s : null;
}

export function setSession(session: Session | null): void {
  cached = session;
  if (typeof window !== "undefined") {
    if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
    else window.sessionStorage.removeItem(KEY);
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** React hook: re-renders when the user signs in or out. */
export function useSession(): Session | null {
  return useSyncExternalStore(subscribe, getSession, () => null);
}
