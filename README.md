# Notes starter

Full-stack starter monorepo with a Rust/Axum backend, a React/Vite frontend, and PostgreSQL 19.

## Layout

- `backend/` — one Rust package (`notes-backend`) organized by feature under `src/features/`; shared modules handle the router, configuration, database, errors, state, and shutdown.
- `frontend/` — React + TypeScript single-page app built with Vite and linted with Oxlint.
- `compose.yaml` — development PostgreSQL 19 service with a health check, loopback-only port, and named volume.
- `backend/.env.example` — committed environment template; `backend/.env` is local and ignored.

## Requirements

- Rust stable with `clippy` and `rustfmt` (see `rust-toolchain.toml`; the backend requires Rust 1.94+).
- Docker with Docker Compose.
- Bun for the frontend and root commit tooling.

## Local setup

Start PostgreSQL and wait until it is healthy:

```sh
docker compose up -d
docker compose ps
```

Create the backend environment file:

```sh
cp backend/.env.example backend/.env
```

Run the backend (it connects to PostgreSQL and fails fast if the database is unavailable):

```sh
cd backend
cargo run
```

In another terminal, install and run the frontend:

```sh
cd frontend
bun install
bun run dev
```

Open <http://localhost:5173>. Vite proxies `/api` requests to the backend at `http://127.0.0.1:3000`, so the browser only uses the frontend origin.

Stop PostgreSQL with `docker compose down`. Use `docker compose down -v` to also delete the local database volume.

## API

- `POST /api/auth/register` accepts `{"email","password"}`, returns `201` with the User (`id`, `email`, `created_at`), and starts a server-side session. Duplicate normalized emails return `409` with `email_taken`; invalid input returns `422` with `validation_error` and `field`.
- `POST /api/auth/login` accepts `{"email","password"}`, returns `200` with the User, and starts a new session with a rotated session identifier. An unknown email or a wrong password returns the same `401` with `invalid_credentials`.
- `GET /api/auth/me` returns the signed-in User, or `401` with `unauthorized`.
- `POST /api/auth/logout` requires a session, revokes only the current server-side session, clears the cookie, and returns `204`.
- `GET /api/health` returns `200 {"status":"ok"}` without touching the database.
- `GET /api/ready` checks PostgreSQL at runtime and returns `200 {"status":"ok"}`, or `503` with code `service_unavailable` when the check fails.
- Unknown API routes return `404` with code `not_found`.

Unsafe API methods require a same-origin `Origin` (or fallback `Referer`), reject cross-site `Sec-Fetch-Site`, and require `X-CSRF: 1`; failures return `403` with `csrf_failed`. The session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, has no `Domain`, and is `Secure` unless `COOKIE_SECURE=false` is set for local HTTP development.

Registration and sign-in are throttled per client IP (default 10 requests per 60 seconds) and return `429` with `rate_limited` when the limit is exceeded. Consecutive failed sign-ins for one User persist a temporary lockout in PostgreSQL (default 5 failures for 15 minutes); while locked, even the correct password returns `429` with `rate_limited`, and another User is unaffected. Successful sign-in clears the User's failure count. Per-IP throttling covers all `/api/auth/*` endpoints, is process-local for the single-instance MVP, resets when the process restarts, and keys on the TCP peer address (behind a reverse proxy all clients share the proxy address unless trusted client-IP forwarding is added, which is out of MVP scope).

Sessions are opaque server-side records in PostgreSQL. Sign-in and registration rotate the session identifier, activity extends the idle timeout, an absolute lifetime caps every session, and a background task deletes expired session records while the server runs. The cookie stores no User data and the browser never receives an API token.

API errors use one JSON envelope:

```json
{"error":{"code":"not_found","message":"The requested resource was not found."}}
```

Error codes and messages are stable English API values; the Vietnamese UI maps codes to interface copy.

## Configuration

The backend reads `backend/.env` in development. The committed template contains:

| Variable        | Purpose                                             | Default                 |
| --------------- | --------------------------------------------------- | ----------------------- |
| `BIND_ADDR`     | Backend listen address                              | `127.0.0.1:3000`        |
| `DATABASE_URL`  | PostgreSQL connection URL                           | required                |
| `APP_ORIGIN`    | Public frontend origin used for request checks      | `http://localhost:5173` |
| `COOKIE_SECURE` | Secure cookie mode; `.env.example` sets `false` for local HTTP development | `true` |
| `LOG_FILTER`    | `tracing` filter for structured request logs        | `info`                  |
| `SESSION_IDLE_TIMEOUT_SECS` | Session expiry after inactivity            | `604800` (7 days)       |
| `SESSION_ABSOLUTE_TIMEOUT_SECS` | Maximum session lifetime                | `2592000` (30 days)     |
| `AUTH_IP_MAX_REQUESTS` | Auth requests allowed per client IP per window | `10`              |
| `AUTH_IP_WINDOW_SECS` | Per-IP throttling window in seconds      | `60`                    |
| `LOGIN_MAX_FAILURES` | Consecutive failed sign-ins before lockout | `5`                  |
| `LOGIN_LOCKOUT_SECS` | Temporary per-User lockout duration in seconds | `900` (15 minutes) |
| `SQLX_OFFLINE`  | Enables offline SQLx builds when query metadata exists | `true`                  |

## Checks

Backend checks need PostgreSQL running (`docker compose up -d`) and `DATABASE_URL` available (`backend/.env` from the setup above is loaded automatically). Tests create an isolated database per test:

```sh
cd backend
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

Feature queries for Users are compile-time checked by SQLx and the offline cache lives in `backend/.sqlx/`. After changing schema or checked SQL, refresh it with `DATABASE_URL=... cargo sqlx prepare`; a clean build with `SQLX_OFFLINE=true` works without a live database.

Frontend checks:

```sh
cd frontend
bun run lint
bun run build
```

CI runs the same backend checks against a PostgreSQL 19 service and the frontend lint and production build. Commit messages are checked locally by Lefthook and in CI from the repository baseline.
