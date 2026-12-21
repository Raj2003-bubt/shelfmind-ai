# Deployment

ShelfMind deploys as **two Vercel projects from this repository**:

| Project | Root directory | Framework | What it serves |
|---|---|---|---|
| API | `backend` | FastAPI (Python 3.12, entrypoint `app/main.py`) | `/api/v1/*`, `/health`, `/docs` |
| Dashboard | `frontend` | Next.js | The dashboard; installable as an app (PWA) |

**Live:** home page https://shelfmind-ai-raj2003.vercel.app · dashboard https://shelfmind-ai-raj2003.vercel.app/dashboard · API https://shelfmind-ai-api-raj2003.vercel.app (Vercel team "Raj2003-bubt", owned by `raj2003-bubt`).
The API's `CORS_ORIGINS` lists this dashboard origin; add any other dashboard address there.
Reads are public; imports, forecast runs and plan building need sign-in (admin account created at
startup from the API project's `ADMIN_USERNAME`/`ADMIN_PASSWORD`; values kept in the git-ignored
`backend/.env.production.local`). Data is kept permanently in a Neon PostgreSQL database.

## Hosted database (Neon PostgreSQL)

The live API stores its data in **Neon Postgres** (free plan: 1 GB, region `iad1`, next to the
API functions), added from the Vercel Marketplace as resource `shelfmind-db` and connected to the
`shelfmind-ai-api` project. The integration manages `DATABASE_URL` (pooled endpoint, used by the
app) and `DATABASE_URL_UNPOOLED` (direct endpoint, for migrations). The backend accepts the plain
`postgres://` URLs such providers give and turns off server-side prepared statements, which a
transaction-mode pooler cannot keep.

Set-up used (2026-12-21): `alembic upgrade head` against the direct URL, then the synthetic demo
snapshot (`backend/demo/shelfmind-demo.db.gz`) copied table by table (15 tables, ids continued).
The data is still synthetic and labelled so; imports of real files add to it.

Schema changes: run `alembic upgrade head` with `DATABASE_URL` set to the direct URL (for example
from `vercel env pull --environment development`) before deploying code that needs them.

**Alternative without a database service:** SQLite seeded from the snapshot at startup
(`DATABASE_URL=sqlite:////tmp/shelfmind.db`, `DATABASE_SEED_FILE=demo/shelfmind-demo.db.gz`).
Vercel functions have no persistent disk, so changes then vanish whenever an instance is recycled.
The previous value is kept in the API project as `SQLITE_DEMO_DATABASE_URL`: disconnect Neon and
rename it back to `DATABASE_URL` to return to that mode.

## API project environment variables

| Variable | Value |
|---|---|
| `DATABASE_URL` | Set by the Neon integration (pooled URL); any PostgreSQL URL works |
| `DATABASE_SEED_FILE` | Only used with a SQLite `DATABASE_URL` (ignored with PostgreSQL) |
| `AUTH_ENABLED` | `true` (required for any public deployment) |
| `ENVIRONMENT` | `production` |
| `SECRET_KEY` | ≥ 32 random characters (**sensitive**) |
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | First administrator, created at startup (**sensitive**) |
| `CORS_ORIGINS` | The dashboard's URL, e.g. `https://<dashboard>.vercel.app` |

Generated values for the planned demo are in the git-ignored `backend/.env.production.local`.

## Dashboard project environment variables

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_API_URL` | The API's production URL, e.g. `https://<api>.vercel.app` (a URL, never a secret) |

Without it the dashboard builds in **demo mode** with static, labelled illustrations.

## Steps (Vercel dashboard)

1. *Add New → Project → Import* `Raj2003-bubt/shelfmind-ai`, root directory `backend`, add the API
   variables above, deploy. Note the production URL.
2. Import the same repository again, root directory `frontend`, set `NEXT_PUBLIC_API_URL`, deploy.
3. Set the API's `CORS_ORIGINS` to the dashboard URL and redeploy the API.
4. Check `https://<api>/health/db` and open the dashboard; sign in with the admin account.

Limits on the Hobby plan: 60 s per request (a forecast run without scikit-learn takes ≈ 15 s on the
demo data), 4.5 MB request bodies (larger imports must be split).

## Installing as an app (PWA)

The dashboard ships a web app manifest and icons. On Android Chrome open the site → menu →
**Install app / Add to Home screen**; on iPhone Safari → Share → **Add to Home Screen**; on desktop
Chrome/Edge use the install icon in the address bar. It opens full-screen with its own icon. A native
APK was not built: the app is a live dashboard that needs the network, so a store-packaged wrapper
would add nothing but maintenance.

## Continuous integration

`.github/workflows/ci.yml` runs backend tests on SQLite and PostgreSQL 17, `alembic check`, and the
frontend lint, type check and build on every push to `master` and every pull request. Changing
workflow files needs a GitHub token with the `workflow` scope (`gh auth refresh -h github.com -s workflow`).
