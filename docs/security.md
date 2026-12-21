# Authentication and security (Phase 9)

## Model

- **Reads are public.** Every `GET` endpoint works without signing in, so the dashboard can be shown.
- **Changes need an account** when `AUTH_ENABLED=true`: `POST /api/v1/imports/{entity}`,
  `POST /api/v1/forecast/runs` and `POST /api/v1/inventory/plans` require role **analyst** or **admin**.
- Roles: `viewer` < `analyst` < `admin`. With `AUTH_ENABLED=false` (local default) nothing is checked.

## Implementation (standard library only)

| Piece | How |
|---|---|
| Password hashing | `hashlib.scrypt` (n=2¹⁴, r=8, p=1, 16-byte salt), constant-time compare |
| Tokens | HS256 JWT signed with `SECRET_KEY` (≥ 32 chars), `exp` checked; default lifetime 480 min |
| Login throttle | 5 failures per 15 minutes per username and per client IP → `429` (in memory, per instance) |
| Users | `users` table (migration `6c362268a791`); create with `scripts/create_user.py` or `ADMIN_USERNAME`/`ADMIN_PASSWORD` at startup |
| Startup checks | `ENVIRONMENT=production` with auth on and a weak `SECRET_KEY` refuses to start |
| Headers | `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Cache-Control: no-store` on `/api/` |
| CORS | Only `CORS_ORIGINS`; no credentials; methods GET/POST/OPTIONS; headers Authorization, Content-Type, Accept |
| Frontend | Token kept in `sessionStorage` (cleared when the tab closes or on a 401); security headers set in `next.config.ts` |

## Creating a user

```powershell
cd backend
$env:SHELFMIND_PASSWORD = "<at least 10 characters>"   # or omit to be prompted
.\.venv\Scripts\python.exe scripts\create_user.py analyst1 --role analyst
```

## Limitations

- No password reset, sign-up or user-management screens (CLI only).
- The login throttle is per process; behind several instances it is per instance.
- Tokens cannot be revoked before they expire (change `SECRET_KEY` to invalidate all).
