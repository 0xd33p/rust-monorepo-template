# Notes starter

Full-stack starter monorepo with a Rust/Axum backend, a React/Vite frontend, and PostgreSQL 19.

## Layout

- `backend/` — one Rust package (`notes-backend`) organized by feature under `src/features/`; shared modules handle the router, configuration, database, errors, state, and shutdown.
- `frontend/` — React + TypeScript single-page app built with Vite and linted with Oxlint.
- `acceptance/` — Playwright browser acceptance driver against the real PostgreSQL, Axum, and Vite stack; generated artifacts stay untracked.
- `compose.yaml` — development PostgreSQL 19 service with a health check, loopback-only port, and named volume.
- `backend/.env.example` — committed environment template; `backend/.env` is local and ignored.

## Requirements

- Rust stable with `clippy` and `rustfmt` (see `rust-toolchain.toml`; the backend requires Rust 1.94+).
- Docker with Docker Compose.
- Bun for the frontend, commit tooling, and browser acceptance driver.
- Playwright Chromium (`bunx playwright install chromium`) for browser acceptance.
- `sqlx-cli` with PostgreSQL support when refreshing the committed offline query cache.

## Quickstart from a clean clone

Install JavaScript dependencies in the repository root and frontend:

```sh
bun install
cd frontend
bun install
cd ..
```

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

In another terminal, run the frontend:

```sh
cd frontend
bun run dev
```

Open <http://localhost:5173>. Vite proxies `/api` requests to the backend at `http://127.0.0.1:3000`, so the browser only uses the frontend origin.

Stop PostgreSQL with `docker compose down`. Use `docker compose down -v` to also delete the local database volume.

## API

- `GET /api/setup/status` is public and rate-limited, returns `Cache-Control: no-store`, and reports `{"required": bool, "token_configured": bool}`.
- `POST /api/setup/admin` accepts `{"token","email","password"}`, requires same-origin CSRF and per-IP rate limiting, creates the first admin User with the built-in `admin` role, records it as the protected owner, completes setup, signs it in, and returns `201` with the User. It returns `400 bad_request`, `403 csrf_failed`, `403 invalid_setup_token`, `409 setup_completed`, `409 email_taken`, `422 validation_error`, `429 rate_limited`, or `503 setup_unavailable` as appropriate.
- `POST /api/auth/register` accepts `{"email","password"}`, returns `201` with the User (`id`, `email`, `created_at`), starts a server-side session, and assigns the built-in `member` role in the same transaction. Duplicate normalized emails return `409` with `email_taken`; invalid input returns `422` with `validation_error` and `field`; throttling returns `429` with `rate_limited`.
- `POST /api/auth/login` accepts `{"email","password"}`, returns `200` with the User, and starts a new session with a rotated session identifier. An unknown email or a wrong password returns the same `401` with `invalid_credentials`; per-IP throttling or a temporary lockout returns `429` with `rate_limited`.
- `GET /api/auth/me` returns the signed-in User with id, email, creation time, and the sorted effective permission codes (`permissions`), or `401` with `unauthorized`.
- `POST /api/auth/logout` requires a session, revokes only the current server-side session, clears the cookie, and returns `204`.
- `GET /api/notes` requires a session and `notes:read`, and returns the signed-in User's Notes newest first, or `200 []`.
- `POST /api/notes` requires `notes:create` and accepts `{"title","body"}`, returning `201` with the created Note (`id`, `title`, `body`, `created_at`). The title is trimmed and must be 1-120 characters; the body may be empty and is at most 10,000 characters; invalid input returns `422` with `validation_error` and `field`.
- `DELETE /api/notes/{id}` requires `notes:delete` and returns `204` for the owner. A missing Note or one owned by another User returns `404` with `not_found`; an invalid UUID returns `400` with `bad_request`.
- Guarded Note routes return `403` with `forbidden` when the signed-in User lacks the required permission, before parsing or validating input.
- `GET /api/permissions` returns the fixed permission catalogue as `200` with sorted `{code, description}` entries.
- `GET /api/roles` returns all roles as `200` with `{id, key, name, permissions, created_at}`; built-in roles have `key` `admin` or `member`, custom roles have `null`, and permissions are sorted.
- `POST /api/roles` accepts `{"name","permissions"}`, trims the name to 1-64 characters, enforces case-insensitive unique names, accepts only permission codes from the catalogue, and returns `201` with the custom role. Conflicts return `409 role_name_taken` with `field: "name"`; invalid fields return `422 validation_error` with `field` `name` or `permissions`.
- `PUT /api/roles/{id}` replaces a custom role's name and permissions and returns `200` with the role. Unknown roles return `404 not_found`, invalid UUIDs return `400 bad_request`, built-in roles return `409 builtin_role_immutable`, duplicate names return `409 role_name_taken`, and an edit that would remove the final `roles:manage` assignment returns `409 last_admin_required`.
- `DELETE /api/roles/{id}` deletes an unassigned custom role and returns `204`. Built-in roles return `409 builtin_role_immutable`; roles still assigned to a User return `409 role_in_use`; unknown roles return `404 not_found`.
- `GET /api/users?email=` searches Users by case-insensitive email substring (1-254 characters after trimming) and returns `200` with `{id, email, created_at, role_ids, is_owner}`. A blank query returns `422 validation_error` with `field: "email"`; unknown matches return `200 []`.
- `PUT /api/users/{id}/roles` accepts `{"role_ids": [uuid, ...]}`, validates the User and every role identifier, and replaces the User's assignments in one transaction. Unknown Users or roles return `404 not_found`; invalid path UUIDs return `400 bad_request`; invalid role identifiers return `422 validation_error` with `field: "role_ids"`; demoting the protected owner below `roles:manage` returns `409 protected_owner`; and a change that would remove the final `roles:manage` holder returns `409 last_admin_required`. Success returns `200` with the updated User summary.
- `DELETE /api/users/{id}` rejects attempts to delete the protected owner with `409 protected_owner` and leaves assignments unchanged; every other target returns `404 not_found` because User deletion is not exposed through the API. Invalid UUIDs return `400 bad_request`.
- Management endpoints require a session and `roles:manage`: unauthenticated requests return `401 unauthorized` and Users without the permission return `403 forbidden` before input or path validation. Unsafe management requests also require the normal CSRF checks.
- `GET /api/health` returns `200 {"status":"ok"}` without touching the database.
- `GET /api/ready` checks PostgreSQL at runtime and returns `200 {"status":"ok"}`, or `503` with code `service_unavailable` when the check fails.
- Unknown API routes return `404` with code `not_found`.

Unsafe API methods require a same-origin `Origin` (or fallback `Referer`), reject cross-site `Sec-Fetch-Site`, and require `X-CSRF: 1`; failures return `403` with `csrf_failed`. Malformed JSON returns `400` with `bad_request`.

API errors use one JSON envelope:

```json
{"error":{"code":"validation_error","message":"The request contains invalid fields.","field":"email"}}
```

`field` appears on `validation_error`, `email_taken`, and `role_name_taken` to identify the rejected input and is omitted from other errors. Error codes and messages are stable English API values; the Vietnamese UI maps codes to interface copy.

## Roles and permissions

Authorization uses flat Core RBAC in PostgreSQL (`roles`, `permissions`, `role_permissions`, `user_roles`). The fixed permission catalogue is:

| Permission | Purpose | Guarded route |
| --- | --- | --- |
| `notes:create` | Create a Note | `POST /api/notes` |
| `notes:read` | List own Notes | `GET /api/notes` |
| `notes:update` | Future Note editing; seeded but unused | None |
| `notes:delete` | Delete own Note | `DELETE /api/notes/{id}` |
| `roles:manage` | RBAC administration | `/api/permissions`, `/api/roles`, `/api/users` |

The built-in `admin` role holds all five permissions and the built-in `member` role holds the four `notes:*` permissions. Database triggers keep both built-in roles immutable and undeletable and prevent removing or changing their permission grants; `admin` can receive permissions added to the catalogue by future migrations. New Users receive `member` in the same transaction as registration, and the RBAC migration backfills existing Users into `member`.

Users with `roles:manage` can manage custom roles and User role assignments through the API and the Vietnamese admin screen: list the permission catalogue and roles, create custom roles, edit their names and permissions, delete unassigned custom roles, search Users by email, show the protected-owner badge, and replace a User's role assignments. Built-in roles stay immutable in both the API and the database. Role and User-role mutations run under the singleton `instance_setup` row lock: changes that would leave no User with `roles:manage` return `409 last_admin_required`, deleting an assigned role returns `409 role_in_use`, and removing the protected owner's `roles:manage` capability or deleting the owner returns `409 protected_owner`; concurrent changes cannot remove the final capability. Role create/update/delete, permission grant/revoke, User role grant/revoke, and rejected guard events are logged without secrets. The header shows the "Quản trị" navigation only when `GET /api/auth/me` includes `roles:manage`; the server remains authoritative for every management request.

The protected owner is recorded in `instance_setup.owner_user_id` during onboarding or CLI recovery. The management API rejects replacing the owner's role assignments if the result would drop every role granting `roles:manage` (whether the built-in `admin` role or a custom role grants it), rejects editing a custom role if that edit would strip the owner's final `roles:manage` capability, and rejects `DELETE /api/users/{id}` for the owner; all of these return `409 protected_owner` and leave assignments unchanged. `instance_setup.owner_user_id` uses `ON DELETE RESTRICT` so PostgreSQL also rejects deleting the owner directly. User deletion is not supported through the API.

Transferring ownership remains an operator CLI/SQL action with no API endpoint. An operator with database access should grant the new owner the `admin` role if needed and then update the singleton owner under the same row lock, for example:

```sql
begin;
select singleton from instance_setup where singleton = true for update;
insert into user_roles (user_id, role_id)
select u.id, r.id
from users u
cross join roles r
where u.email = 'new-owner@example.com'
  and r.key = 'admin'
on conflict (user_id, role_id) do nothing;
update instance_setup
set owner_user_id = (select id from users where email = 'new-owner@example.com')
where singleton = true;
commit;
```

Verify the new owner's email exists and has `roles:manage` before committing; the old owner keeps their existing role assignments unless the operator changes them separately.

A permission-aware extractor checks the required permission with a live SQL query before request-body or path validation, after CSRF and authentication checks. There is no permission cache, so revoking a permission or role assignment takes effect on the next request. Permissions gate only the verb: every Note query stays owner-scoped, and another User's Note remains `404` even with all Note permissions.

## First-run setup

Prerequisites: PostgreSQL reachable through `DATABASE_URL`, the public frontend origin in `APP_ORIGIN`, TLS in production with `COOKIE_SECURE=true`, and an operator-supplied `SETUP_TOKEN` for a fresh deployment. Generate the token with `openssl rand -base64 32` and keep it out of URLs, logs, and browser storage. When set, the token must be 16-256 non-whitespace characters; invalid configuration fails startup fast, and the token value is never logged or echoed. An empty or absent `SETUP_TOKEN` is treated as unset.

On a fresh database the backend logs a warning when setup is pending without a token and rejects admin creation; the frontend shows a Vietnamese setup-unavailable message. With a token configured, the frontend renders the Vietnamese onboarding screen at `/` and collects the token, email, password, and password confirmation. On success it creates the first admin User with the built-in `admin` role, records it as `instance_setup.owner_user_id`, marks setup complete, and signs the admin in. Setup state is durable: replaying the request with a valid token returns `409 setup_completed`, and setup stays closed even if every admin is later removed. Normal registration stays open before setup, assigns only `member`, and never promotes an existing email during onboarding. Startup warns when setup is complete but `SETUP_TOKEN` is still set; remove the token from the environment and restart after onboarding.

There is no API reset. If onboarding was raced or misconfigured before any data exists, an operator resets the fresh deployment by recreating the database (locally `docker compose down -v` then `docker compose up -d`); for deployments with existing data, recover with the operator CLI or database access rather than reopening setup.

### Operator recovery CLI

An operator with server and database access can grant the built-in `admin` role to an existing User without creating an account or handling a password:

```sh
cd backend
cargo run -- admin grant user@example.com
```

Run the built binary directly as `notes-backend admin grant <email>` with `DATABASE_URL` set. The email is normalized; a missing argument, invalid email, or unknown User exits non-zero without creating a User or password. The command displays the matched User's ID, email, and creation time and waits for `y`/`yes` confirmation; declining aborts with no changes. On confirmation it runs one transaction under the same `instance_setup` row lock as onboarding, grants the built-in `admin` role idempotently, and when setup is pending also sets `completed_at` and `owner_user_id` to that User. A concurrent onboarding that completes setup first makes the CLI abort with no changes, and a CLI completion prevents onboarding from winning. Successful and failed runs return exit code `0` or non-zero with a message; passwords and setup tokens are never logged.

## Auth limitations and security

Registration and sign-in use local email and password only. Email verification, password recovery, MFA, passkeys, OIDC, and social login are out of MVP scope. First-run onboarding, the operator `admin grant` recovery CLI, role management, and User role assignment through the API and Vietnamese admin screen are available, with protected-owner and last-admin guards enforced on the server.

Sessions are opaque server-side records in PostgreSQL. Sign-in and registration rotate the session identifier, activity extends the idle timeout, an absolute lifetime caps every session, and a background task deletes expired session records while the server runs. The cookie stores no User data and the browser never receives an API token. The session cookie is `HttpOnly`, `SameSite=Lax`, `Path=/`, has no `Domain`, and is `Secure` unless `COOKIE_SECURE=false` is set for local HTTP development.

TLS is required before any public exposure. Keep `COOKIE_SECURE=true` in production, terminate TLS at the reverse proxy, and set `APP_ORIGIN` to the public HTTPS origin; the committed `.env.example` disables `COOKIE_SECURE` only for local HTTP development.

Registration and sign-in are throttled per client IP (default 10 requests per 60 seconds) and return `429` with `rate_limited` when the limit is exceeded. Consecutive failed sign-ins for one User persist a temporary lockout in PostgreSQL (default 5 failures for 15 minutes); while locked, even the correct password returns `429` with `rate_limited`, and another User is unaffected. Successful sign-in clears the User's failure count. Per-IP throttling covers all `/api/auth/*` endpoints, is process-local for the single-instance MVP, resets when the process restarts, and keys on the TCP peer address. Behind a reverse proxy all clients share the proxy address unless trusted client-IP forwarding is added, which is out of MVP scope. Horizontal scaling would require a shared per-IP store.

## Notes sample removal

The Notes feature is a disposable sample proving the full path from React through Axum and SQLx to PostgreSQL. Health and auth keep working after removing Notes:

1. Delete `backend/src/features/notes/` and `backend/tests/notes/`, remove `pub mod notes;` from `backend/src/features/mod.rs`, and remove `notes` from the `features` import and `.merge(notes::routes())` from `backend/src/app.rs`.
2. Delete `backend/migrations/20261227000003_create_notes.sql`. Reset the local database volume with `docker compose down -v` so migration history matches the remaining migration files, then start PostgreSQL again and apply the remaining migrations with `cd backend && cargo sqlx migrate run` (or let the backend startup run them).
3. Regenerate the SQLx offline cache against the migrated database: `cd backend && DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter cargo sqlx prepare -- --all-features`. Delete any stale `backend/.sqlx/query-*.json` files that belonged only to Notes queries, then verify with `DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter cargo sqlx prepare --check -- --all-features` and `SQLX_OFFLINE=true cargo check`.
4. Delete `frontend/src/notes/` and `frontend/src/api/notes.ts`, then remove the Notes bootstrap and screen references from `frontend/src/App.tsx`, `frontend/src/auth/session.ts`, and `frontend/src/auth/SignedInShell.tsx`.
5. The browser acceptance driver asserts the Notes sample; delete or adapt the Notes scenarios in `acceptance/` (`journey.ts`, `isolation.ts`, and Notes helpers in `ui.ts` and `config.ts`) and regenerate artifacts. Backend auth and health tests remain.
6. Run the backend and frontend checks below; `/api/health`, `/api/ready`, and the auth routes remain working.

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
| `SETUP_TOKEN`   | Optional first-run setup token; 16-256 non-whitespace characters when set, empty/absent means unset | unset |
| `SQLX_OFFLINE`  | Enables offline SQLx builds when query metadata exists | `true`                  |

## Browser acceptance

From the repository root, install root and frontend dependencies and the Playwright browser once, then run the single acceptance command:

```sh
bun install
cd frontend
bun install
cd ..
bunx playwright install chromium
bun run acceptance
```

`bun run acceptance` starts PostgreSQL through Docker Compose when it is not already running, recreates the dedicated `starter_acceptance` database for a clean run, starts the Axum backend with a fixed `SETUP_TOKEN` and the Vite frontend, and drives headless Chromium against the real same-origin `/api` path with no API, database, or frontend mocks. It stops the processes it started afterward and exits non-zero on any failure. It requires ports `3000` and `5173` to be free. The run raises `AUTH_IP_MAX_REQUESTS` to `1000` because all isolated browser contexts share the loopback address; all other defaults and the real throttle implementation remain active.

The driver first covers first-run onboarding at 390px and 1440px on the clean database: Vietnamese setup copy, password confirmation mismatch, validation and wrong-token errors, successful admin creation with automatic sign-in, and the setup screen hidden after completion. It then signs in as the onboarded admin at 390px and 1440px and covers the admin screen: permission catalogue and built-in roles, Vietnamese role-name validation, creating and editing a custom role, confirmed deletion, User search, role assignment taking effect and revocation, protected-owner and last-admin rejection, hidden admin controls for a member, and server `403 forbidden` enforcement on management endpoints. It then covers registration with automatic sign-in, Vietnamese registration and Note validation, Note creation and persistence across reload, cancelling deletion without a request, confirming deletion, sign-out and sign-in again, the generic sign-in error, and two isolated browser contexts proving each User sees only their own Notes and cannot delete the other's Note.

Each run clears and regenerates `acceptance/artifacts/`:

- `result.json` — machine-readable pass/fail scenario and check output.
- `screenshots/` — 390px and 1440px views including onboarding, admin role and user-role management, protected-owner and last-admin rejections, hidden-member controls, validation, created and deleted Note, login error, and isolation states.
- `traces/` — Playwright traces for each onboarding, admin, main, and isolation run.
- `videos/onboarding-1440.webm`, `videos/admin-1440.webm`, and `videos/main-1440.webm` — desktop journey videos.
- `logs/` — backend and frontend logs.

Artifacts are untracked and excluded by `.gitignore`. Set `ACCEPTANCE_HEADED=1` to watch the browser.

## Checks

The feature-by-feature acceptance checklist lives in `docs/FEATURES.md`.

Backend checks need PostgreSQL running (`docker compose up -d`) and `DATABASE_URL` available (`backend/.env` from the setup above is loaded automatically). Tests create an isolated database per test:

```sh
cd backend
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

SQLx queries are compile-time checked and the offline cache lives in `backend/.sqlx/`. After changing schema or checked SQL, apply migrations to the `DATABASE_URL` database (`cargo sqlx migrate run`), refresh the cache with `DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter cargo sqlx prepare -- --all-features`, and verify with `DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter cargo sqlx prepare --check -- --all-features`. A clean build with `SQLX_OFFLINE=true` works without a live database.

Root harness check:

```sh
bun run test
```

Frontend checks:

```sh
cd frontend
bun run lint
bun run build
```

Commit messages are validated locally by Lefthook and in CI from the repository baseline. CI runs the same backend checks against a PostgreSQL 19 service, the frontend lint and production build, and commitlint. Current system shape and domain language live in `docs/ARCHITECTURE.md`.
