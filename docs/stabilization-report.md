# ShelfMind AI — Foundation Stabilization Sprint Report

> **Source:** transcribed from the PDF report `ShelfMind_Foundation_Stabilization_Report.pdf` (November 2026).
> **Commit:** `707bc6c` · **Branch:** `master`
>
> This is a historical record. Results below were reported at the time of the sprint;
> see [Verification notes (December 2026)](#verification-notes-december-2026) for what was re-checked later.

## Verification results (as reported)

| Check | Result | Detail |
|---|---|---|
| `pytest tests/ -v` | 3/3 passed | Python 3.12.10, pytest 8.3.3 |
| `npm.cmd run lint` | 0 errors | ESLint, Next.js 16.4.6 |
| `npm.cmd run build` | Build succeeded | Turbopack, TypeScript check clean |

## Issues fixed

1. **Header fetched hardcoded `localhost:8000` in production.** `frontend/lib/api.ts` now exports
   `getApiBaseUrl()`, which reads `NEXT_PUBLIC_API_URL`. If it is absent or empty, the header starts
   in demo state and skips fetches. States: demo, checking, connected, offline.
2. **Store selector silently did nothing.** The selector is now disabled and labelled
   "All Stores — Filter Planned"; store-level filtering depends on live POS integration.
3. **7D/30D/90D buttons only changed the title.** `frontend/lib/syntheticData.ts` provides
   `getSalesChartData(range)` with distinct deterministic points and labels per window
   (7D: 3-day EMA; 30D: 7-day EMA; 90D: 21-day EMA).
4. **Model dropdown implied deployed models.** Options are prefixed "Planned:", the table column reads
   "Target Algorithm (Planned)", and a footnote states no model is trained or deployed.
5. **Forecast axis labels / confidence-interval wording.** Separate label arrays for 7-day and 30-day
   horizons; legend reads "P10–P90 Prediction Interval (illustrative — not a validated confidence band)".
6. **Sidebar "ML Ready" badge** changed to "Prototype".
7. **Header responsiveness / overlap.** Adjusted breakpoints, "DEMO ENV" badge, `whitespace-nowrap`,
   title truncation and aria-labels.
8. **Transfers summary said 6 routes but showed 3 rows.** UI now says 3 sample rows of 6 simulated routes
   and labels the heuristic as a non-operational demo.
9. **README and architecture.md inaccuracies.** Updated for the single-page app, env vars, deployment,
   demo mode, source-file table and ADR-006/007.
10. **FastAPI health API.** Left unchanged; all three health tests passed.

## Files

New: `frontend/lib/api.ts`, `frontend/lib/syntheticData.ts`, `frontend/.env.local.example`.

Modified: `frontend/components/Header.tsx`, `Sidebar.tsx`, `SalesAnalyticsSection.tsx`,
`DemandForecastingSection.tsx`, `StockTransfersSection.tsx`, `README.md`, `docs/architecture.md`.

## Remaining limitations (as reported)

- Store filtering is disabled until live POS data and backend store endpoints exist.
- All charts are static synthetic illustrations; no model is trained or connected.
- The backend has only `GET /health`.
- No authentication or database exists.

## Verification notes (December 2026)

A read-only audit of the workspace found:

- Commit `707bc6c` changed **9 files (+458 / −155)**. `frontend/.env.local.example` was listed as new
  but was never committed, because `frontend/.gitignore` ignored all `.env*` files. Fixed in the
  baseline commit that followed: the template is now explicitly allowed and committed.
- The docs still said Next.js 15 / Tailwind 3; the installed versions are Next.js 16.4.6 and
  Tailwind CSS 4.3.3. Fixed in the same baseline commit.
- Backend tests (3/3), ESLint (0 errors) and `tsc --noEmit` (0 errors) were re-run and passed.
