"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon, AlertTriangleIcon, XIcon } from "./Icons";
import { type Toast, onToast } from "../lib/toast";

const LIFETIME_MS = 6000;

/** Shows notifications from lib/toast in the bottom-right corner; screen readers hear them politely. */
export function Toaster() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(
    () =>
      onToast((t) => {
        setToasts((list) => [...list.slice(-2), t]);
        setTimeout(
          () => setToasts((list) => list.filter((x) => x.id !== t.id)),
          LIFETIME_MS,
        );
      }),
    [],
  );

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[22rem] max-w-[calc(100vw-2rem)] flex-col gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="glass pointer-events-auto flex items-start gap-3 rounded-2xl p-4 shadow-2xl shadow-black/50 [animation:toast-in_220ms_ease-out]"
        >
          {t.tone === "done" ? (
            <CheckCircleIcon className="mt-0.5 h-5 w-5 shrink-0 text-mint" />
          ) : (
            <AlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-lamp" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-50">{t.title}</p>
            {t.detail && (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-300">
                {t.detail}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              setToasts((list) => list.filter((x) => x.id !== t.id))
            }
            aria-label="Dismiss"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100/10 hover:text-slate-100"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
