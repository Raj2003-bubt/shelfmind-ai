"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { SearchIcon } from "./Icons";
import { TAB_KEYS, type TabKey } from "./Sidebar";
import { isDemoMode } from "../lib/api";
import {
  type PlanItem,
  listItems,
  listPlans,
  ordersCsvUrl,
} from "../lib/inventory";
import { transfersCsvUrl } from "../lib/operations";
import { openPlanItem } from "../lib/nav";

const TAB_LABELS: Record<TabKey, string> = {
  overview: "Overview",
  analytics: "Sales analytics",
  forecasting: "Demand forecasting",
  inventory: "Inventory health",
  transfers: "Stock transfers",
  data: "Data import",
};

const STATUS_TEXT: Record<string, string> = {
  stockout: "out of stock",
  below_reorder_point: "below reorder point",
  order_due: "order due",
  healthy: "healthy",
  overstock: "overstock",
  no_demand: "no demand",
  no_snapshot: "no stock data",
};

type Entry = {
  id: string;
  group: string;
  label: string;
  sub?: string;
  hint?: string;
  run: () => void;
};

/** Ctrl/Cmd + K: jump to a tab, find a product in the latest plan, or download the lists. */
export function CommandPalette({
  onSelectTab,
}: {
  onSelectTab: (tab: TabKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [planId, setPlanId] = useState<number | null>(null);
  const [found, setFound] = useState<{ q: string; items: PlanItem[] } | null>(
    null,
  );
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const live = !isDemoMode();
  const router = useRouter();

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    if (!live || planId !== null) return;
    const controller = new AbortController();
    listPlans(1, controller.signal)
      .then((p) => setPlanId(p.items[0]?.id ?? null))
      .catch(() => undefined);
    return () => controller.abort();
  }, [open, live, planId]);

  const q = query.trim();
  useEffect(() => {
    if (!open || !live || planId === null || q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      listItems(
        planId,
        { search: q, sort: "urgency", limit: 8, offset: 0 },
        controller.signal,
      )
        .then((page) => setFound({ q, items: page.items }))
        .catch(() => undefined);
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, live, planId, q]);

  const entries = useMemo<Entry[]>(() => {
    const lower = q.toLowerCase();
    const out: Entry[] = [];
    for (const tab of TAB_KEYS) {
      if (!lower || TAB_LABELS[tab].toLowerCase().includes(lower)) {
        out.push({
          id: `tab-${tab}`,
          group: "Go to",
          label: TAB_LABELS[tab],
          run: () => onSelectTab(tab),
        });
      }
    }
    if (live && planId !== null) {
      const orders = ordersCsvUrl(planId);
      const transfers = transfersCsvUrl({ plan_id: planId, min_units: 2 });
      const downloads: Entry[] = [];
      if (orders)
        downloads.push({
          id: "dl-orders",
          group: "Download",
          label: "Order list (CSV)",
          hint: `plan #${planId}`,
          run: () => window.location.assign(orders),
        });
      if (transfers)
        downloads.push({
          id: "dl-transfers",
          group: "Download",
          label: "Suggested transfers (CSV)",
          hint: `plan #${planId}`,
          run: () => window.location.assign(transfers),
        });
      out.push(
        ...downloads.filter(
          (d) =>
            !lower ||
            d.label.toLowerCase().includes(lower) ||
            "download".includes(lower),
        ),
      );
    }
    if (found && found.q === q && planId !== null) {
      for (const i of found.items) {
        out.push({
          id: `item-${i.id}`,
          group: "Products in the latest plan",
          label: i.product_name,
          sub: `${i.store_name} · ${i.sku}`,
          hint: STATUS_TEXT[i.status] ?? i.status,
          run: () => openPlanItem(planId, i.id),
        });
      }
    }
    out.push({
      id: "home",
      group: "Go to",
      label: "Home page",
      run: () => router.push("/"),
    });
    return out.filter(
      (e) => e.id !== "home" || !lower || "home page".includes(lower),
    );
  }, [q, live, planId, found, onSelectTab, router]);

  const choose = (e: Entry) => {
    close();
    e.run();
  };
  const current = Math.min(active, Math.max(entries.length - 1, 0));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden md:flex items-center gap-2 rounded-xl border border-slate-700/70 bg-slate-800/60 px-3 py-1.5 text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200"
      >
        <SearchIcon className="h-3.5 w-3.5" />
        Search products and pages
        <kbd className="rounded border border-slate-700 px-1.5 font-mono text-[10px] text-slate-500">
          Ctrl K
        </kbd>
      </button>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search products and pages"
        className="flex md:hidden h-9 w-9 items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800"
      >
        <SearchIcon className="h-5 w-5" />
      </button>

      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-start justify-center bg-night/70 px-4 pt-[12vh] backdrop-blur-sm"
            onMouseDown={close}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Search"
              className="popover w-full max-w-xl overflow-hidden rounded-2xl shadow-2xl shadow-black/60 [animation:palette-in_160ms_ease-out]"
              onMouseDown={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 border-b border-slate-100/10 px-4">
                <SearchIcon className="h-4 w-4 shrink-0 text-slate-500" />
                <input
                  ref={input}
                data-focus-ring="off"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-activedescendant={
                    entries[current]
                      ? `${listId}-${entries[current].id}`
                      : undefined
                  }
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") close();
                    else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      setActive((a) => Math.min(a + 1, entries.length - 1));
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      setActive((a) => Math.max(a - 1, 0));
                    } else if (e.key === "Enter" && entries[current]) {
                      e.preventDefault();
                      choose(entries[current]);
                    }
                  }}
                  placeholder={
                    live ? "Type a product, SKU or page…" : "Type a page…"
                  }
                  className="h-14 w-full bg-transparent text-base text-slate-100 outline-none placeholder:text-slate-500"
                />
                <kbd className="rounded border border-slate-700 px-1.5 font-mono text-[10px] text-slate-500">
                  Esc
                </kbd>
              </div>
              <ul
                id={listId}
                role="listbox"
                className="max-h-[50vh] overflow-y-auto p-2"
              >
                {entries.length === 0 && (
                  <li className="px-3 py-6 text-center text-sm text-slate-500">
                    Nothing matches “{q}”.
                  </li>
                )}
                {entries.map((e, i) => (
                  <li key={e.id} role="presentation">
                    {(i === 0 || entries[i - 1].group !== e.group) && (
                      <p className="px-3 pb-1 pt-3 text-[11px] font-medium text-slate-500">
                        {e.group}
                      </p>
                    )}
                    <div
                      id={`${listId}-${e.id}`}
                      role="option"
                      aria-selected={i === current}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(e)}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-sm ${
                        i === current
                          ? "bg-lamp/12 text-slate-50"
                          : "text-slate-300"
                      }`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate">{e.label}</span>
                        {e.sub && <span className="block truncate text-xs text-slate-500">{e.sub}</span>}
                      </span>
                      {e.hint && (
                        <span className="shrink-0 font-mono text-[11px] text-slate-500">
                          {e.hint}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
                {live && q.length >= 2 && (!found || found.q !== q) && (
                  <li className="px-3 py-2 text-xs text-slate-500">
                    Searching products…
                  </li>
                )}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
