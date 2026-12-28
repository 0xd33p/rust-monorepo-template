# Features

> **Purpose & maintenance:** This file owns the feature acceptance checklist: what the product does, how to try it, and what must happen. Keep one row per feature and update its status and acceptance criteria when behaviour changes; tick a feature only after trying it against the code, and delete rows for removed features. Do not duplicate the API contract, architecture, or operations details from [ARCHITECTURE.md](ARCHITECTURE.md) or the setup guide in [README.md](../README.md); link to them instead.

What the product does, for acceptance. Each row says what to do and what must happen. Checked against the code on 2026-12-28; that is not a production test. Tick a feature only after trying it.

✅ in the code · 🟡 partly · ❌ not built. `Code` names the feature folders, so nothing is left out.

The product is a Vietnamese Notes starter: a fresh deployment is onboarded by creating the first admin through the UI, then visitors register or sign in and create, list and delete their own Notes. `/` redirects to `/setup`, `/login`, or `/notes`; `/login` and `/register` are separate auth routes; `/notes` is the protected Notes workspace with a validated internal return path. Registered Users receive the built-in `member` role, the first admin is the protected owner, and Note routes enforce the fixed permission catalogue. The admin area lives only at `/admin` and requires a fresh admin sign-in there even when Notes is already signed in. Users with `roles:manage` can manage custom roles and User role assignments through the API and Vietnamese admin screens at `/admin/roles` and `/admin/users`; Users with `monitoring:read` can view live HTTP performance, database operation latency, auth outcomes, session cleanup status, bounded history charts, and computed critical/warning alerts on the Vietnamese "Giám sát" screen at `/admin/monitoring`; operators can recover admin access with the `admin grant` CLI.

## Sign in and account

Code: `auth`

| | Feature | Try it | Accept when |
| --- | --- | --- | --- |
| ✅ | Route gate and safe return path | Open `/` while setup is pending, signed out, and signed in; open `/notes` signed out, register from the redirected auth screen; sign in with `next` set to an external URL; visit `/login`, `/register`, or `/setup` while signed in | `/` redirects to `/setup`, `/login`, or `/notes`; signed-out `/notes` redirects to `/login?next=...`; `/login` and `/register` switch modes while preserving the query string; only internal `/notes` targets are restored after sign-in and external `next` values are ignored; signed-in visits to auth or setup routes redirect to `/notes` |
| ✅ | Register | Open `/register` (or open `/login` and switch to "Đăng ký"), enter an email and a 15+ character password twice | A new User is created, signed in automatically, and shown the Notes screen at `/notes` |
| ✅ | Password requirements | Open the register form | The 15-128 character rule, allowed spaces/characters and common-password rule are shown before submitting |
| ✅ | Password confirmation | Type two different passwords, then submit | A Vietnamese error appears next to confirmation; no request is sent; your input stays |
| ✅ | Duplicate email | Register the same email again with different capitalisation | An email error appears without revealing another session or password |
| ✅ | Sign in | Open `/login` and use a registered email and password | You land on `/notes`; wrong email and wrong password show the same generic Vietnamese error |
| ✅ | Sign out | Press "Đăng xuất" in the header | This session ends and returns to `/login`; another signed-in browser session still works |
| ✅ | Session persistence | Reload the page, open a new tab, and sign in from a second browser | All signed-in tabs/devices stay signed in independently |
| ✅ | Session lifetime | Wait past the configured idle timeout, or past the absolute timeout | The next request returns you to `/login` with "Phiên đăng nhập đã hết hạn" |
| ✅ | Email normalisation | Register ` User@Example.com ` | The account and sign-in use the trimmed lowercase email |
| ✅ | Password storage | Register, then inspect the database and logs | The database stores an Argon2id hash; plaintext password and session secrets never appear in logs or responses |
| ✅ | Auth throttling | Send more than 10 auth requests per minute from one IP | Further requests return `429` with `rate_limited`; the limit resets after the configured window |
| ✅ | Sign-in lockout | Fail sign-in 5 times in a row for one User, then use the right password | The User gets `429 rate_limited` for the lockout window; another User is unaffected; a successful sign-in before lockout clears the failures |
| ❌ | Forgot password | None | Not built |
| ❌ | Email verification | None | Not built |
| ❌ | Two-factor sign-in or passkeys | None | Not built |
| ❌ | Social / OIDC sign-in | None | Not built |

## Notes

Code: `notes`

| | Feature | Try it | Accept when |
| --- | --- | --- | --- |
| ✅ | Signed-in header | Sign in | Your email and "Đăng xuất" are visible on the Notes screen |
| ✅ | Empty state | Sign in with an account that has no Notes | The Notes list has a clear empty state and the create form is available |
| ✅ | Create a Note | Enter a title and body, press "Tạo ghi chú" | The Note is saved and appears at the top of the list from the server response |
| ✅ | Title rules | Submit a title of spaces only, or over 120 characters | A Vietnamese validation message appears near the title; what you typed stays in the form |
| ✅ | Body rules | Submit an empty body, then a body over 10,000 characters | Empty body is accepted; the over-limit body shows a Vietnamese error and stays in the form |
| ✅ | Title trimming | Submit a title with leading/trailing spaces | The saved title is trimmed in the list and after reload |
| ✅ | Pending submit | Submit while the network is slow | The submit button disables and shows "Đang lưu…" so repeated clicks cannot create duplicates |
| ✅ | List persistence | Reload after creating Notes | Notes remain, newest first |
| ✅ | Delete confirmation | Press "Xóa" on a Note | An inline "Xóa ghi chú này?" confirmation appears with "Xác nhận xóa" and "Hủy" |
| ✅ | Cancel delete | Press "Hủy" | The Note stays; no delete request is sent |
| ✅ | Confirm delete | Press "Xác nhận xóa" | The Note disappears only after the server returns `204`; a failed request keeps it visible with an error |
| ✅ | Owner isolation | Sign in as two different Users in separate browsers | Each User sees only their own Notes; deleting the other User's Note returns `404` with `not_found` and leaves it intact |
| ✅ | Session expiry in use | Expire the session, then submit or delete | You return to sign-in with the expiry notice; stale Notes are not left on screen as if saved |
| ❌ | Edit a Note | None | No update endpoint or edit control is built; `notes:update` is seeded for future editing |

## Onboarding and RBAC

Code: `auth`, `setup`, `notes`, `rbac`, `cli`

| | Feature | Try it | Accept when |
| --- | --- | --- | --- |
| ✅ | First-run admin onboarding | Start with a fresh database, open `/` (redirected to `/setup`), and enter email, password and confirmation | Pending setup follows [First-run setup](ARCHITECTURE.md#first-run-setup); the first admin is created with the built-in `admin` role and protected owner, setup completes, and the admin is signed into Notes at `/notes` |
| ✅ | Setup validation and replay protection | Try setup with malformed input, an existing email, a replayed request, or two concurrent requests | Validation `422`, existing email `409 email_taken`, and only one replay/concurrent request can win; after completion setup stays permanently disabled with `409 setup_completed` |
| ✅ | Setup status and UI | Request `GET /api/setup/status`, and open `/` while setup is pending and after completion | Status is public, rate-limited, `Cache-Control: no-store`, and reports `required`; the UI redirects `/` to `/setup` and shows the Vietnamese setup screen with email, password and confirmation; after completion `/setup` redirects to `/login` or `/notes` and never shows setup again |
| ✅ | Registration during pending setup | Register a User before onboarding completes, then complete setup with a different email | Registration succeeds and assigns only `member`; onboarding never promotes the existing email and the member keeps Notes access |
| ✅ | Admin portal re-authentication | Sign in as an admin at `/login`, confirm Notes has no admin entry, open `/admin` and sign in again | `/admin` always shows its own login gate for a non-admin-scoped session, even when Notes is signed in; admin login establishes the admin scope, returns to `/admin` if rejected, and normal Notes login cannot call admin or monitoring APIs (`401 unauthorized`); leaving the admin area clears the admin scope and returns to `/notes` |
| ✅ | Unlimited roles and fixed permissions | Open `/admin`, sign in with `roles:manage`, view the permission catalogue and built-in roles at `/admin/roles`, then create, edit, and delete a custom role | Migrations seed exactly six permissions including `monitoring:read`, and built-in `admin`/`member` roles (admin receives all six, member only the four `notes:*`); custom roles have trimmed case-insensitively unique 1-64 character names, valid permission sets, and the API returns the shared error envelope for conflicts and invalid input |
| ✅ | Permission checks on Notes | Remove a User's `user_roles` rows (or use a role without the needed `notes:*` grant), then create, list or delete | Missing permission returns `403 forbidden` before body or path validation; multi-role grants combine, revocation applies on the next request, and another User's Note still returns `404` |
| ✅ | Admin roles and permissions UI | Sign in with and without `roles:manage`, open `/admin` and sign in again; check `/admin/roles` and `/admin/users` | Users with `roles:manage` see the admin sections "Vai trò & quyền" and "Người dùng" with the permission catalogue, roles, and custom role create/edit/delete controls; Notes never exposes an admin entry; other Users cannot pass `/admin` login, only see permitted admin sections, and management endpoints still return `403 forbidden` |
| ✅ | User role assignment | Sign in at `/admin` with `roles:manage`, open "Người dùng" (`/admin/users`), search Users by email, change role checkboxes, and save | Search requires `roles:manage`, returns matching Users with current role IDs, and shows the protected-owner badge; saving calls `PUT /api/users/{id}/roles`, validates identifiers and role sets transactionally, returns the shared error envelope for unknown Users/roles and validation failures, and changes take effect on the next request |
| ✅ | Protected owner and last-admin guard | Try removing the protected owner's Admin role, editing the owner's custom role to drop `roles:manage`, or calling `DELETE /api/users/{id}` for the owner; also try editing a role or User assignment that removes the final `roles:manage` holder, including concurrent requests | Owner demotion, owner role edit, and owner deletion return `409 protected_owner` and leave assignments unchanged; removing the final `roles:manage` assignment returns `409 last_admin_required` under the `instance_setup` row lock; deleting an assigned role returns `409 role_in_use`; non-owner API deletion returns `404 not_found` |
| ✅ | Operator `admin grant` recovery CLI | From `backend/`, run `cargo run -- admin grant <email>` for an existing User as an operator with `DATABASE_URL` configured | Missing argument, invalid email, or unknown User exits non-zero without creating a User or password; the command prints User ID, email, and creation time and waits for confirmation; declined confirmation aborts unchanged; confirmed grant adds the built-in `admin` role idempotently in one transaction under the setup lock, completes pending setup with `owner_user_id` set to that User, and concurrent onboarding cannot also win; passwords never appear in output |

## Monitoring

Code: `monitoring`, `rbac`

| | Feature | Try it | Accept when |
| --- | --- | --- | --- |
| ✅ | Monitoring overview API | Request `GET /api/monitoring/overview` with no window, `5m`, `15m`, `1h`, and an invalid window anonymously, from a normal Notes session, as a `member`, as a custom role with `roles:manage` only, as a custom role with `monitoring:read`, and as built-in `admin` after `POST /api/admin/session` | Anonymous and normal Notes sessions without admin scope return `401 unauthorized`; callers without `monitoring:read` return `403 forbidden` before query checks even with `roles:manage`; invalid windows return `422 validation_error` with field `window`; missing defaults to `5m`; admin-scoped `monitoring:read` and `admin` sessions return `200` with `Cache-Control: no-store` and collected timestamp, selected window, service/database-readiness status, version, uptime, live HTTP KPIs, windowed KPIs, sampled series, process and database pool telemetry, database operation latency/error telemetry, normalized endpoint breakdown, fixed-name auth event counters, session cleanup background task status, and computed alerts; monitoring traffic is excluded; responses contain no emails, passwords, tokens, cookies, session IDs, Note content, raw IDs, or query strings |
| ✅ | Computed monitoring alerts | Narrow database readiness, fail or stale the session cleanup task, exceed the 5xx rate or p95 thresholds, reach 80% database pool utilization or process CPU, then recover and open "Giám sát" at 390px and 1440px | The backend returns critical alerts for database readiness failure and failed or stale (no success for over 2 hours) background tasks and warning alerts when live 5xx rate exceeds 5%, p95 exceeds 1 second, pool utilization reaches 80%, or CPU reaches 80%; thresholds use strict or inclusive boundaries as documented and clear after recovery; each alert has a fixed code, `warning` or `critical` severity, and optional fixed task name with no sensitive data; the screen shows a green "Ổn định" state with no alerts and Vietnamese warning and critical alert states with responsive layout |
| ✅ | Bounded history and time-window charts | Switch "Giám sát" between 5 phút, 15 phút, and 1 giờ at 390px and 1440px and inspect the charts | A background sampler records at most 720 points at 5-second intervals, stops cleanly on shutdown, and supports injected clock/interval/capacity tests; switching windows requests the selected window, updates charts and KPI values, and renders traffic, latency p50/p95/p99, CPU, memory, and database pool charts with lightweight SVG/CSS and clear empty states |
| ✅ | Process and database pool telemetry | Scrape `GET /metrics` on the internal listener and open "Giám sát" as a `monitoring:read` User at 390px and 1440px | Prometheus exposes process CPU, resident memory, thread count, and open file descriptors where supported, plus database pool size/idle/active/max gauges; overview reports live process and pool values, with unsupported process fields as `null`; pool values stay within configured bounds under concurrent requests; the Vietnamese resource panel shows CPU, memory, threads, open files, and pool usage, with "Không có dữ liệu" when fields are unavailable |
| ✅ | Auth event telemetry | Exercise sign-in success, failed sign-in, lockout, IP rate limiting, registration, setup completion, and CSRF rejection; open "Giám sát" and scrape `GET /metrics` | `auth_events_total{event="..."}` and the overview `auth` object increment the matching fixed counters (`sign_in_lockout` counts sign-in attempts rejected while an account is locked) with no emails, passwords, tokens, cookies, or session identifiers; the Vietnamese auth outcome panel shows all seven labels and updates its counters when refreshed |
| ✅ | Session cleanup telemetry | Start the backend and open "Giám sát" before and after cleanup cycles, including a failing cycle in tests; scrape `GET /metrics` | The session cleanup task reports `pending` before the first cycle with null last-success and duration; a successful cycle records its timestamp and duration and resets consecutive failures; failures set `error` and increment consecutive failures; Prometheus exposes the matching background task gauges and the Vietnamese background task panel shows the cleanup task, status, last success, duration, and consecutive failures |
| ✅ | Database operation telemetry | Exercise auth sign-in/register, setup status, Notes create/list/delete, RBAC role and User management, and session cleanup; scrape `GET /metrics`, request `GET /api/monitoring/overview`, and open "Giám sát" at 390px and 1440px | Auth lookup/throttle/registration, setup checks/completion, Notes list/create/delete, RBAC permission/role/User management, and session cleanup record duration observations and error counters under fixed operation labels; Prometheus exposes `database_operation_duration_seconds` and `database_operation_errors_total`; the overview includes `database.operations` with operation, requests, p50/p95/p99 latency, and errors; failed operations increment error counters; labels never include user identifiers, emails, SQL text, query strings, Note content, or free-form errors; the Vietnamese "Thao tác cơ sở dữ liệu" table shows operation names, request counts, latency percentiles, error counts, an empty state, and updates after new operations |
| ✅ | "Giám sát" screen | Sign in at `/admin` with `monitoring:read` and open "Giám sát" (`/admin/monitoring`) at 390px and 1440px; compare `member`, `roles:manage`-only, and `monitoring:read`-only Users | "Giám sát" appears only inside the admin area for admin-scoped sessions with `monitoring:read`, independently of `roles:manage`; screen loads lazily and shows Vietnamese status header, green/warning/critical alert panel, KPI cards, process and database pool resource panel, database operations table, auth outcome panel, background task panel, endpoint table, last-updated time, 5-second auto-refresh with pause/resume, no polling while another admin section or Notes is active, loading, empty, error, and stale-data states, and leaving admin clears the scope so `/admin` requires signing in again |

## API and security

Code: shared `app`, `config`, `csrf`, `error`, `session`, `throttle`, `health`, `monitoring`

| | Feature | Try it | Accept when |
| --- | --- | --- | --- |
| ✅ | Health and readiness | Request `GET /api/health` and `GET /api/ready` | Health returns `200` without touching the database; readiness checks PostgreSQL and returns `200` or `503 service_unavailable` |
| ✅ | Internal Prometheus metrics listener | Start with `METRICS_BIND_ADDR` unset, then set it to a loopback address, call the API, and scrape `GET /metrics` on the metrics address; also try an invalid address or an occupied port | Unset or empty opens no extra listener and leaves health/readiness unchanged; when set, `/metrics` returns Prometheus text with build/uptime, request totals and duration histogram labelled by method, matched route template, and status, and an in-flight gauge labelled by method and matched route template; health/readiness/metrics/monitoring traffic is excluded; unmatched paths use one fixed label; no emails, passwords, cookies, sessions, tokens, query strings, Note content, or raw path IDs appear; metrics are isolated per app instance; invalid configuration or bind failure stops startup with a clear error; SIGTERM stops both listeners cleanly |
| ✅ | Uniform error envelope | Send malformed JSON, an unknown API route, an unsupported HTTP method, or an invalid Note UUID | Responses use `{"error":{"code","message"}}` with stable English codes; validation errors also include `field`; unsupported methods return `405 method_not_allowed` |
| ✅ | CSRF protection | Send an unsafe API request from another origin, without `X-CSRF`, or with a cross-site fetch header | The request is rejected with `403 csrf_failed`; same-origin requests with `X-CSRF: 1` succeed |
| ✅ | Session cookie safety | Inspect the Set-Cookie header after sign-in | Cookie is HttpOnly, SameSite=Lax, Path=/, has no Domain, and is Secure unless local `COOKIE_SECURE=false` is set |
| ✅ | Session cleanup | Run the server past session expiry | Expired session records are deleted by the background task; shutdown stops the task cleanly |
| ✅ | Structured request logs | Inspect backend logs after auth and Notes requests | Method/path/status/latency are logged; passwords, cookies, tokens and session identifiers are absent |
| ✅ | Graceful shutdown | Send Ctrl+C or SIGTERM to the backend | In-flight work finishes, background tasks stop, and the process exits cleanly |
| ✅ | Config from environment | Start with each documented variable set or missing | Required values fail fast with a clear error; documented defaults apply when optional values are unset |

## Behind the scenes

| | Feature | Accept when |
| --- | --- | --- |
| ✅ | Database migrations | A fresh PostgreSQL database is migrated on startup and the app is ready; repeated startup is safe |
| ✅ | SQLx offline cache | A clean build with `SQLX_OFFLINE=true` passes without a live database; the cache matches checked queries |
| ✅ | Backend checks | `cargo fmt --all -- --check`, Clippy with warnings denied, and tests against real PostgreSQL pass |
| ✅ | Frontend checks | `bun run lint` and `bun run build` pass |
| ✅ | Design-system auth and setup screens | Install frontend from public npm, open `/admin`, `/login`, `/register`, `/setup`, and the session error screen at 390px and 1440px, and submit validation and auth flows | Frontend pins `@0xd33p/ui@0.3.0` from public npm with no registry token; its stylesheet is imported once; the admin login, auth, setup, and session-error screens use `Button`, `Input`, and `Field` while preserving Vietnamese labels, field-level `role="alert"` errors, password requirements, form errors, loading/disabled behavior, session retry, and admin/auth/setup flows; lint, build, and browser acceptance pass |
| ✅ | Design-system admin shell and role management (`/admin/roles`) | Sign in to `/admin` and open `/admin/roles` at 390px and 1440px; leave admin, sign out, validate role names, toggle permissions, and create/edit/cancel-delete/confirm-delete custom roles | Admin header actions and `/admin/roles` use `Button`, `Input`, `Field`, and `Checkbox`; role badges, permission chips, and panel layout stay template CSS; inline delete confirmation stays inline; Vietnamese copy, field-level `role="alert"` errors, ARIA wiring, loading/disabled behavior, and permission enforcement remain unchanged; lint, build, and browser acceptance pass |
| ✅ | Browser acceptance | `bun run acceptance` runs the real PostgreSQL + backend + Vite stack, produces result, screenshots, traces, video and logs, and exits non-zero on failure |
| ✅ | CI and commit lint | Backend, frontend and commitlint workflows run for changes; local hooks enforce the icon-header commit format |

## Acceptance checklist

- [ ] Onboard the first admin on a clean database at 390px and 1440px, including validation errors, replay/concurrent setup yielding one admin, and hidden-after-completion.
- [ ] Verify `/` redirects to `/setup`, `/login`, or `/notes` by state; `/notes` redirects signed-out visitors to `/login?next=...`; internal `next` is restored, external `next` is ignored, and signed-in `/login`, `/register`, and `/setup` redirect to `/notes`.
- [ ] Verify the design-system admin login, auth, setup, and session-error screens at 390px and 1440px: public-npm `@0xd33p/ui@0.3.0`, Vietnamese labels/copy, field and form errors, password requirements, loading state, wrong-credential error, session retry, and member rejection remain unchanged.
- [ ] Verify the design-system admin shell and `/admin/roles` screens at 390px and 1440px: header actions, role-name validation ARIA, permission checkbox accessible names, role create/edit/cancel-delete/delete flows, loading/disabled states, and Vietnamese copy remain unchanged.
- [ ] Sign up, sign out, sign in again.
- [ ] Create, reload, cancel-delete and confirm-delete a Note.
- [ ] Verify Vietnamese validation errors and the generic sign-in error.
- [ ] Verify two Users cannot see or delete each other's Notes.
- [ ] Verify a User without a role gets `403 forbidden` on Notes while a `member` keeps access.
- [ ] Verify the admin portal at 390px and 1440px: no admin entry in Notes, `/admin` requires fresh login even with a Notes session, admin login rejects members, Notes-session admin APIs return `401 unauthorized`, leaving admin clears the scope, and `/admin/roles`, `/admin/users`, and `/admin/monitoring` URL navigation and direct refresh work.
- [ ] Verify admin role and user-role management at 390px and 1440px: permission catalogue, built-in roles, role-name validation, create/edit/delete custom role, User search, role assignment, protected-owner and last-admin rejection, and hidden admin controls plus server `403 forbidden` for a member.
- [ ] Verify the operator `admin grant` CLI for unknown User, declined confirmation, successful and idempotent grant, pending-setup completion, and concurrency with onboarding.
- [ ] Verify the monitoring overview permission matrix, `window` validation, `no-store` contract, and "Giám sát" screen inside `/admin/monitoring` at 390px and 1440px: admin nav visibility, green/warning/critical alert states and recovery transitions, KPI cards, history charts and 5m/15m/1h selector, process and database pool resource panel, database operations table with fixed labels and live update after a Notes create, auth outcome panel, background task panel with pending/healthy/error states, endpoint table, polling pause/resume, inactive-view stop in another admin section and Notes, loading/empty/error/stale states, unavailable-field fallback, re-login after leaving admin, and no sensitive data.
- [ ] Verify computed alert thresholds from the backend overview: database readiness failure and failed/stale background task critical alerts, 5xx rate above 5%, p95 above 1 second, pool utilization at or above 80%, and process CPU at or above 80% warning alerts, with no sensitive data in alerts.
- [ ] Verify the documented performance measurement workflow runs against a release build and real PostgreSQL, and that README, architecture monitoring/security/permission sections, and this checklist match current behaviour.
- [ ] Verify health, readiness, CSRF rejection and session expiry behavior.
- [ ] Verify the internal metrics listener with `METRICS_BIND_ADDR` unset and set: `/metrics` content type and families, excluded routes, no sensitive labels, invalid or busy address startup failure, and graceful shutdown with the backend.
- [ ] Run backend checks, frontend checks, and browser acceptance before accepting.
