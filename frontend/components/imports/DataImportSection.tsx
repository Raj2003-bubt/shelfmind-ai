"use client";

import React, { useEffect, useState } from "react";
import { isDemoMode } from "../../lib/api";
import { toast } from "../../lib/toast";
import { actionError } from "../../lib/http";
import type { Page } from "../../lib/forecast";
import {
  ENTITIES,
  type Entity,
  type EntityColumns,
  type ImportBatch,
  type ImportBatchDetail,
  fetchEntities,
  listImports,
  uploadImport,
} from "../../lib/operations";
import { Panel, SELECT_CLS, StatusCard } from "../analytics/ui";
import { fmtDate, fmtInt } from "../analytics/format";

type Loaded<T> = { key: string; data: T } | { key: string; error: string };

const STATUS_CLS: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-300",
  completed_with_errors: "bg-amber-500/15 text-amber-300",
  failed: "bg-rose-500/15 text-rose-300",
};

/** Upload CSV/XLSX files to the API and see the import history. */
export function DataImportSection() {
  if (isDemoMode()) {
    return (
      <StatusCard text="Data import needs the ShelfMind API. This deployment runs in demo mode without a backend (set NEXT_PUBLIC_API_URL)." />
    );
  }
  return <LiveDataImport />;
}

function LiveDataImport() {
  const [reload, setReload] = useState(0);
  const [lists, setLists] = useState<Loaded<{ entities: EntityColumns[]; history: Page<ImportBatch> }> | null>(null);
  const [entity, setEntity] = useState<Entity>("sales");
  const [file, setFile] = useState<File | null>(null);
  const [policy, setPolicy] = useState<"skip" | "update">("skip");
  const [synthetic, setSynthetic] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ImportBatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const key = String(reload);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchEntities(controller.signal), listImports(15, controller.signal)])
      .then(([entities, history]) => setLists({ key, data: { entities, history } }))
      .catch((err) => {
        if (!controller.signal.aborted) setLists({ key, error: err instanceof Error ? err.message : "Unexpected error." });
      });
    return () => controller.abort();
  }, [key]);

  function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    setResult(null);
    uploadImport(entity, file, { duplicate_policy: policy, is_synthetic: synthetic })
      .then((r) => {
        setResult(r);
        setReload((n) => n + 1);
        toast(
          r.rows_rejected > 0 ? `Imported with ${r.rows_rejected} rows rejected` : "Import finished",
          `${r.rows_inserted} new, ${r.rows_updated} updated${r.rows_rejected > 0 ? `, ${r.rows_rejected} rejected (listed below)` : ""}.`,
          r.rows_rejected > 0 ? "warn" : "done",
        );
      })
      .catch((err) => setError(actionError(err)))
      .finally(() => setBusy(false));
  }

  const data = lists && "data" in lists ? lists.data : null;
  const columns = data?.entities.find((c) => c.entity === entity);

  return (
    <div className="space-y-6">
      <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-slate-800 shadow-sm space-y-1">
        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">LIVE API</span>
        <h2 className="font-display text-2xl text-slate-50">Data Import</h2>
        <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
          Upload CSV (UTF-8) or Excel files. Every row is validated; valid rows are saved and rejected rows are listed with the
          reason. Load in this order: stores and suppliers, then products, then sales and inventory. Then run a forecast and
          build an inventory plan.
        </p>
      </div>

      <Panel title="Upload a file">
        <form onSubmit={upload} className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              What is in the file
              <select value={entity} onChange={(e) => setEntity(e.target.value as Entity)} className={SELECT_CLS}>
                {ENTITIES.map((en) => (
                  <option key={en} value={en}>
                    {en}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              File
              <input
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-slate-200"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Rows that already exist
              <select value={policy} onChange={(e) => setPolicy(e.target.value as "skip" | "update")} className={SELECT_CLS}>
                <option value="skip">Keep the saved row</option>
                <option value="update">Overwrite with the file</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-400 pb-2">
              <input type="checkbox" checked={synthetic} onChange={(e) => setSynthetic(e.target.checked)} />
              This is sample/synthetic data
            </label>
            <button
              type="submit"
              disabled={!file || busy}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Uploading…" : "Upload"}
            </button>
          </div>
          {columns && (
            <p className="text-[11px] text-slate-500">
              Required columns: <span className="font-mono text-slate-300">{columns.required.join(", ")}</span>
              {columns.optional.length > 0 && (
                <>
                  {" "}· optional: <span className="font-mono text-slate-400">{columns.optional.join(", ")}</span>
                </>
              )}
            </p>
          )}
        </form>
        {error && <p className="text-xs text-rose-300" role="alert">{error}</p>}
        {result && (
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 text-xs space-y-2" role="status">
            <p>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_CLS[result.status] ?? "bg-slate-800 text-slate-300"}`}>
                {result.status.replaceAll("_", " ")}
              </span>{" "}
              <span className="text-slate-300">
                {result.file_name}: {fmtInt(result.rows_inserted)} added, {fmtInt(result.rows_updated)} updated,{" "}
                {fmtInt(result.rows_skipped_existing)} kept, {fmtInt(result.rows_rejected)} rejected of {fmtInt(result.rows_total)} rows.
              </span>
            </p>
            {result.message && <p className="text-slate-400">{result.message}</p>}
            {result.errors_preview.length > 0 && (
              <ul className="list-disc pl-5 text-slate-400 space-y-0.5">
                {result.errors_preview.slice(0, 10).map((er) => (
                  <li key={`${er.row_number}-${er.column}-${er.error_code}`}>
                    Row {er.row_number}
                    {er.column ? ` · ${er.column}` : ""}: {er.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Import history" subtitle="Most recent first">
        {lists === null && <p className="text-xs text-slate-400">Loading…</p>}
        {lists && "error" in lists && <p className="text-xs text-rose-300">Could not load the history: {lists.error}</p>}
        {data && (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full min-w-[720px] text-xs">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-800">
                  <th className="py-2 px-1 font-semibold">#</th>
                  <th className="py-2 px-1 font-semibold">When</th>
                  <th className="py-2 px-1 font-semibold">Type</th>
                  <th className="py-2 px-1 font-semibold">File</th>
                  <th className="py-2 px-1 font-semibold">Status</th>
                  <th className="py-2 px-1 font-semibold text-right">Rows</th>
                  <th className="py-2 px-1 font-semibold text-right">Added</th>
                  <th className="py-2 px-1 font-semibold text-right">Rejected</th>
                  <th className="py-2 px-1 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody>
                {data.history.items.map((b) => (
                  <tr key={b.id} className="border-b border-slate-800/60">
                    <td className="py-2 px-1 text-slate-500">{b.id}</td>
                    <td className="py-2 px-1 text-slate-300">{fmtDate(b.started_at.slice(0, 10))}</td>
                    <td className="py-2 px-1 text-slate-300">{b.entity_type}</td>
                    <td className="py-2 px-1 text-slate-200 truncate max-w-[200px]" title={b.file_name}>{b.file_name}</td>
                    <td className="py-2 px-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${STATUS_CLS[b.status] ?? "bg-slate-800 text-slate-300"}`}>
                        {b.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtInt(b.rows_total)}</td>
                    <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtInt(b.rows_inserted)}</td>
                    <td className="py-2 px-1 text-right tabular-nums text-slate-300">{fmtInt(b.rows_rejected)}</td>
                    <td className="py-2 px-1 text-slate-400">{b.is_synthetic ? "synthetic" : "real"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-slate-500">{data.history.total} imports in total.</p>
          </div>
        )}
      </Panel>
    </div>
  );
}
