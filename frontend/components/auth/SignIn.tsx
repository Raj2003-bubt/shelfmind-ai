"use client";

import React, { useEffect, useState } from "react";
import { isDemoMode } from "../../lib/api";
import { setSession, useSession } from "../../lib/auth";
import { fetchAuthConfig, login } from "../../lib/operations";

/** Header control: sign in / out when the API requires it for changes. Hidden in demo mode. */
export function SignIn() {
  const session = useSession();
  const [authEnabled, setAuthEnabled] = useState<boolean | null>(null);
  const [open, setOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isDemoMode()) return;
    const controller = new AbortController();
    fetchAuthConfig(controller.signal)
      .then((c) => setAuthEnabled(c.auth_enabled))
      .catch(() => {
        if (!controller.signal.aborted) setAuthEnabled(null);
      });
    return () => controller.abort();
  }, []);

  if (isDemoMode() || !authEnabled) return null;

  if (session) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="hidden sm:inline text-slate-400">
          {session.username} <span className="text-slate-500">({session.role})</span>
        </span>
        <button
          type="button"
          onClick={() => setSession(null)}
          className="px-2.5 py-1.5 rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800"
        >
          Sign out
        </button>
      </div>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    login(username.trim(), password)
      .then((t) => {
        setSession({ token: t.access_token, username: t.user.username, role: t.user.role, expiresAt: Date.now() + t.expires_in * 1000 });
        setPassword("");
        setOpen(false);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Sign-in failed."))
      .finally(() => setBusy(false));
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white"
      >
        Sign in
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4" role="dialog" aria-modal="true" aria-labelledby="signin-title">
          <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-xl">
            <div>
              <h2 id="signin-title" className="text-base font-bold text-slate-100">Sign in to ShelfMind</h2>
              <p className="mt-1 text-xs text-slate-400">
                Everyone can view the dashboard. Importing data, running forecasts and building plans need an analyst account.
              </p>
            </div>
            <label className="block text-xs text-slate-400">
              Username
              <input
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </label>
            <label className="block text-xs text-slate-400">
              Password
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
              />
            </label>
            {error && <p className="text-xs text-rose-300" role="alert">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="px-3 py-2 rounded-lg border border-slate-700 text-xs text-slate-300 hover:bg-slate-800">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy || !username || !password}
                className="px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Signing in…" : "Sign in"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
