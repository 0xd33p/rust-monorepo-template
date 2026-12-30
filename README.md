# Notes Starter

Full-stack starter monorepo with a **Rust/Axum** API, a **React/Vite** SPA, **PostgreSQL 19**, secure session auth, role-based access control, and first-run admin onboarding.

> **Scope:** Project front door: what the starter is, feature highlights, quick start, configuration, and checks; maintenance rules live in [AGENTS.md](AGENTS.md#documentation-maintenance).

## 🎯 Goal

Let a product team ship their product, not their platform.

Product developers focus only on product features while the template owns the platform: authentication, authorization, security defaults, database conventions, monitoring, admin, testing, CI, and production operations. The goal is the best product template in the world: the fastest and safest onboarding and development loop, with production-grade defaults out of the box.

Everything in this repository is measured against that goal: safe defaults, clear template/product boundaries, strong tests, a world-class inner loop, and production-grade tooling and documentation.

![Rust](https://img.shields.io/badge/Rust-1.94-000?logo=rust&logoColor=white)
![Axum](https://img.shields.io/badge/Axum-0.8-000?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61dafb?logo=react)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19-4169e1?logo=postgresql&logoColor=white)
![Bun](https://img.shields.io/badge/Bun-tooling-fbf0df?logo=bun)

## ✨ Features

| Area | What you get |
| --- | --- |
| 🔐 Auth & sessions | Register, sign in and sign out with email/password; Argon2id hashing; opaque server-side sessions in PostgreSQL with the User's password version; 7-day idle and 30-day absolute expiry; background cleanup; signed-in password change keeps the current session (including admin scope) and revokes other sessions |
| ✉️ Email verification | Registration creates an unverified User (`email_verified: false`), signs them in, and, when SMTP is configured, emails a Vietnamese 24-hour `/verify-email#token=...` link stored only as a SHA-256 hash; while unverified, the signed-in layout shows a persistent Vietnamese notice above product routes and the signed-in `/change-password` route with a resend button backed by `POST /api/auth/resend-verification` (uniform `204`, 60-second cooldown, `503` when SMTP is unset, session expiry on `401`); `POST /api/auth/verify-email` consumes the single-use token and sets the verified state in one transaction, and `/verify-email` confirms the link whether signed out or signed in, refreshing a signed-in User while leaving the session usable and removing the notice; register, login, me, and admin session payloads expose `email_verified`; setup creates the first admin verified and the migration backfills existing Users as verified; housekeeping deletes Users still unverified 24 hours after registration with cascading roles, notes, throttle rows, and tokens, while verified Users are never deleted |
| 📧 Password reset and change | "Quên mật khẩu?" on `/login` opens the Vietnamese `/forgot-password` screen; `POST /api/auth/password/forgot` always confirms generically, stores a single SHA-256 token hash per User with a cooldown, and sends a Vietnamese fragment link by optional SMTP; the emailed link opens `/reset-password` whether signed out or signed in, validates the new password and confirmation, consumes the token once, updates the Argon2id hash, increments `password_version` to revoke every existing Notes and admin-scoped session on its next request, clears lockout and reset tokens, and returns to sign-in to use the new password; Mailpit is provided locally. The shared signed-in sidebar and user menu link "Đổi mật khẩu" to `/change-password`, where a signed-in User confirms their current password and sets a new one; `POST /api/auth/password/change` is CSRF-protected and rate-limited, wrong current attempts count toward the persisted lockout, success keeps the current session (with admin scope) signed in and revokes every other session on its next request, clears lockout and reset tokens, and returns `204` |
| 🛡️ Abuse protection | Per-IP throttling on `/api/auth/*`, persisted per-user lockout after repeated failed sign-ins, and generic sign-in errors that do not reveal registered emails |
| 👑 First-run onboarding | Durable setup state, first admin creation through the UI, protected owner, and no default credentials |
| 🔐 Admin portal | Separate `/admin` area with fresh admin sign-in and server-enforced admin session scope; the product area has no admin navigation |
| 🧩 RBAC | Built-in `admin` and `member` roles, unlimited custom roles, six fixed permissions, Vietnamese admin screens for roles and user role assignment |
| 🚧 Safety guards | Protected owner cannot be demoted or deleted via API; the last `roles:manage` holder cannot be removed or stripped; built-in roles are immutable; assigned roles cannot be deleted |
| 📝 Notes | Owner-scoped create, list and delete with validation, inline delete confirmation, and permission checks on every route |
| 🎨 UI foundation | Tailwind CSS v4 and shadcn/ui Base UI components (Nova preset, neutral CSS variables, Geist font, Lucide icons) with CLI-installed card layouts for auth, onboarding, admin login, and session-error screens plus a shared sidebar-08 signed-in layout (mobile sheet, site header, user menu) for product routes, `/change-password`, and the admin workspace with permission-gated admin navigation; Notes, change-password, the verification notice, admin roles/users/denial screens, and monitoring panels and charts use shadcn primitives and Tailwind with `frontend/src/index.css` as the single stylesheet; current coverage is tracked in [FEATURES.md](docs/FEATURES.md) |
| 🧰 Operator tools | `app-backend admin grant <email>` recovery CLI with confirmation and shared setup lock |
| 🔒 Request security | Same-origin checks and `X-CSRF: 1` on unsafe requests, `HttpOnly`/`SameSite=Lax` session cookies, uniform JSON error envelope, secret-free structured logs |
| 🚀 Operations | `/api/health` and `/api/ready`, optional internal Prometheus `/metrics` listener (disabled by default), migrations on startup, SQLx offline query cache, graceful shutdown, structured request tracing |
| 📈 Monitoring | Authenticated `GET /api/monitoring/overview` live and windowed HTTP KPIs, bounded 1-hour history, endpoint breakdown, process resources, database pool, database operation latency and error telemetry, auth outcome counters, background session cleanup telemetry, and computed critical/warning alerts plus the lazy-loaded Vietnamese "Giám sát" screen inside `/admin/monitoring` with green/warning/critical alert panel, 5m/15m/1h window selector, shadcn Chart (Recharts) history charts, database operations table, auth and background task panels, 5-second polling, pause/resume, and stale/error states for `monitoring:read` Users |
| 📦 Dependency security | Renovate updates Cargo, root/frontend Bun manifests, and GitHub Actions with commitlint-compatible commits; CI audits `backend/Cargo.lock` against RustSec on dependency changes and weekly (see [Dependencies](docs/ARCHITECTURE.md#dependencies)) |
| 🧬 Downstream products | Shared-history product creation, a fetch-only `template` remote, tagged releases, merge-based update pull requests, and `bun run init` to remove the Notes sample, add a working Vietnamese starter feature, and regenerate the SQLx cache (see [Downstream products](docs/ARCHITECTURE.md#downstream-products)) |
| 🧩 Feature scaffold | `bun run feature:new <slug> [--label <label>]` scaffolds a complete product slice across the backend module, append-only permission migration, backend test, frontend page and route labels, and acceptance config without touching template-owned files |
| ✅ Quality gates | Root `bun run check:fast` inner loop, `bun run check` full pre-merge checks, and `bun run benchmark` onboarding and inner-loop baseline, backend unit/integration tests against real PostgreSQL, frontend lint/typecheck/unit tests/build, Playwright browser acceptance at 390px and 1440px, GitHub Actions CI |

## 🧱 Tech stack

| Layer | Stack |
| --- | --- |
| Backend | Rust 1.94 (edition 2024), Axum 0.8, Tokio, SQLx 0.9, tower-sessions, Argon2id, lettre SMTP, tracing |
| Frontend | React 19, TypeScript, React Router, Vite 8, Tailwind CSS 4, shadcn/ui (Base UI, Nova preset, Geist, Lucide), Recharts charts, Oxlint, Vietnamese UI |
| Database | PostgreSQL 19 via Docker Compose |
| Auth | Local email/password, server-side sessions, CSRF middleware, permission-aware extractor |
| Testing | Cargo tests, frontend Bun unit tests, root Bun harness, Playwright browser acceptance |
| Tooling | Bun, Lefthook, Commitlint, GitHub Actions |

## 🚀 Quick start

### Requirements

- [Bun](https://bun.sh) matching the `packageManager` pin in `package.json`
- Rust toolchain from `rust-toolchain.toml` with `clippy` and `rustfmt`, at least the `rust-version` in `backend/Cargo.toml`
- Docker with the Docker Compose plugin

Optional tools: `sqlx-cli` 0.9.1 with the `postgres` and `rustls` features (install with `cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls`); needed for `bun run init`, `bun run check`, `bun run benchmark` onboarding measurements, `bun run db:migrate`, `bun run db:prepare`, `bun run db:check`, offline cache regeneration, and `bun run sample-product`. Playwright Chromium (`bun run acceptance`) and `cargo-watch` (automatic backend reloads during `bun run dev`). `bun run setup` checks the required tools and prints exact install commands for missing optional tools without failing.

### Setup

```sh
bun run setup
```

`bun run setup` verifies the required tools, installs root and frontend dependencies, creates `backend/.env` from `backend/.env.example` only when it is missing (an existing file is never overwritten), and starts PostgreSQL and Mailpit with Docker Compose and waits for their health checks. It is safe to rerun, including after Template updates, and keeps existing database data.

Frontend dependencies install from public npm; no package-registry token is required. Mailpit captures development email on <http://127.0.0.1:8025>; `backend/.env.example` points the backend at its SMTP listener on `127.0.0.1:1025`.

### Run

```sh
bun run dev
```

Open <http://localhost:5173>. `bun run dev` starts PostgreSQL and Mailpit, the backend on <http://127.0.0.1:3000>, and the Vite dev server on <http://127.0.0.1:5173>, waits for `/api/health`, and prefixes the backend and frontend logs. The backend runs through `cargo watch -x run` when `cargo-watch` is installed and falls back to `cargo run` with a note otherwise. The API applies migrations on startup, and Vite proxies `/api` to the backend on `127.0.0.1:3000`.

Local builds compile checked SQLx queries against the running development database because `backend/.env.example` sets `SQLX_OFFLINE=false`, so editing a checked query needs no prepare step. An existing `backend/.env` created earlier keeps its value because `bun run setup` never overwrites it; set `SQLX_OFFLINE=false` there for live-database compilation. On a fresh database, apply migrations with `bun run db:migrate` before the first live-database build (see [SQLx offline cache](docs/ARCHITECTURE.md#sqlx-offline-cache)).

### Stop and clean up

Press Ctrl+C to stop the backend and frontend; `bun run dev` stops the app processes it started and leaves PostgreSQL and Mailpit running. Stop those services with `docker compose down`, or remove the PostgreSQL data volume with `docker compose down -v`.

## 🧩 Your first feature

Create a complete feature slice from the repository root after `bun run setup`:

```sh
bun run feature:new invoices --label "Hóa đơn"
```

`bun run feature:new <slug> [--label <label>]` validates a lowercase slug, derives the route `/invoices` and permission `invoices:read` (labels default from the slug with the Vietnamese `Xem` permission prefix when `--label` is omitted), rejects invalid, reserved, or already registered slugs before changing any file, prints the changed files and next steps, and leaves the changes uncommitted for review. It writes only product-owned areas and one new append-only migration:

1. **Backend product module** (`backend/src/product/`): a permission-guarded `GET` route recording its database operation in monitoring with a runtime query (no `backend/.sqlx/` change), plus permission, database-operation, and route registrations.
2. **Product migration** (`backend/migrations/`): a new UTC second-precision timestamped migration inserting the permission and granting it to `admin` and `member`; published migrations are never edited.
3. **Product backend test** (`backend/tests/product/`): a route test wired into the product test target, proving anonymous denial, member access, and missing-permission denial.
4. **Frontend product module** (`frontend/src/product/`): a page using `ProductRouteProps` and `useProduct`, registered with its required navigation label and Vietnamese permission label while existing routes, labels, and auth copy stay intact.
5. **Product acceptance config** (`acceptance/product/`): the route label, permission code, and permission label added so browser acceptance stays aligned.

The product contract is small: the backend exports `routes`, `ProductPermission`, `ProductDatabaseOperation`, and permission wrapper types from `backend/src/product/`; migrations grant product permissions; and the frontend registers pages and Vietnamese labels through `defineProductModule`. `bun run feature:new` uses the shared generator, for example:

```sql
insert into permissions (code, description)
values ('invoices:read', 'Read invoices');

insert into role_permissions (role_id, permission_code)
select id, 'invoices:read' from roles where key in ('admin', 'member');
```

```ts
permissionLabels: { 'invoices:read': 'Xem hóa đơn' },
routes: [{ path: '/invoices', label: 'Hóa đơn', component: InvoicesPage }],
```

Fast checks after the scaffold:

```sh
bun run db:migrate
bun run check:fast
```

`bun run check:fast` runs the fast inner loop; `bun run check` adds the frontend build, Clippy, all backend tests, the SQLx prepare check, and root tests. See [Checks](docs/ARCHITECTURE.md#checks).

Authentication, RBAC with built-in and custom roles, the `/admin` portal, monitoring, and request security are template-owned and included without product setup; a product feature only owns the slice above. See [Downstream products](docs/ARCHITECTURE.md#downstream-products) for ownership, migrations, and update rules.

## 🧬 Downstream products

Create an empty product repository, clone the Template, and adopt the clone in one command with shared Git history and a fetch-only `template` remote:

```sh
git clone https://github.com/0xd33p/rust-monorepo-template.git my-product
cd my-product
bun run adopt <product-repository-url>
```

`bun run adopt` refuses a dirty worktree, a missing or non-Template `origin`, an existing `template` remote, a missing or Template-identical product URL, and a Template origin with no release tag before changing any Git state; on success it renames the Template remote to fetch-only `template` (push URL `DISABLED`), adds the product repository as `origin`, creates `main` at the latest release tag, pushes it, and prints the next steps. Then merge tagged Template releases in dedicated pull requests; see [Downstream products](docs/ARCHITECTURE.md#downstream-products) for the ownership boundary, extension surface, migration rules, and update procedure.

After the product repository is created and `bun run setup` has prepared PostgreSQL, `backend/.env`, and dependencies, initialize the clean starter product from its root:

```sh
bun run init
bun run init --name "Công ty Hòa Bình" --route /invoices --label "Hóa đơn"
```

`bun run init` requires a clean worktree, a still-present Notes sample, `sqlx-cli`, and a reachable database from `DATABASE_URL` or `backend/.env`; it refuses unknown or malformed flags, invalid or reserved `--route` paths, and other unsafe states before changing files. It performs the forward-only [Notes removal](docs/ARCHITECTURE.md#removing-the-notes-sample) (keeps every published migration and adds timestamped removal and permission migrations), installs one working starter feature in the product-owned backend, frontend, tests, and acceptance files, uses the existing `/logo-square-light.svg`, sets Vietnamese defaults and auth copy, regenerates `backend/.sqlx/` against the migrated database, verifies a clean `SQLX_OFFLINE=true` build, reports the product-owned and new files it changed, and leaves them uncommitted for review.

## 👑 First-run admin

On a fresh database, open <http://localhost:5173>; `/` redirects to `/setup`, where you enter the first admin's email, password, and password confirmation. Setup is permanently disabled after completion; see [First-run setup](docs/ARCHITECTURE.md#first-run-setup) for behavior details.

`/` is an entry redirect: `/setup` while setup is pending, `/login` when signed out, and `/notes` when signed in. `/login` and `/register` are separate auth routes, `/forgot-password` and `/reset-password` handle email recovery, `/verify-email` confirms a registration email from the emailed fragment link whether signed out or signed in, `/change-password` is the reserved signed-in password-change screen reachable from the shared signed-in sidebar and user menu, and `/notes` is the protected Notes workspace; a signed-out visit to `/notes` returns to `/login?next=...` with only internal Notes paths honored after sign-in, and a signed-out `/change-password` visit redirects to `/login`. The product area never shows admin navigation. The admin area is available only by opening `/admin` (roles at `/admin/roles`, users at `/admin/users`, monitoring at `/admin/monitoring`) and signing in again there, even if the account is already signed in to Notes; it uses the same shared signed-in sidebar layout with permission-gated admin navigation in the sidebar and the leave-admin action in the site header. Leaving the admin area clears the admin session scope and returns to `/notes`.

To recover an existing user as admin from the server:

```sh
cd backend
cargo run -- admin grant user@example.com
```

The command shows the matched user and waits for confirmation. Passwords are never logged.

## ⚙️ Configuration

Backend configuration comes from `backend/.env` (see `backend/.env.example`):

| Variable | Purpose | Default |
| --- | --- | --- |
| `BIND_ADDR` | Backend listen address | `127.0.0.1:3000` |
| `METRICS_BIND_ADDR` | Optional internal Prometheus metrics listener address; unset or empty disables it (see [Monitoring](docs/ARCHITECTURE.md#monitoring)) | unset |
| `DATABASE_URL` | PostgreSQL connection URL | required |
| `APP_ORIGIN` | Public frontend origin for request checks | `http://localhost:5173` |
| `COOKIE_SECURE` | Secure session cookie; `.env.example` sets `false` for local HTTP | `true` |
| `LOG_FILTER` | Structured log filter | `info` |
| `SESSION_IDLE_TIMEOUT_SECS` | Session expiry after inactivity | `604800` (7 days) |
| `SESSION_ABSOLUTE_TIMEOUT_SECS` | Maximum session lifetime | `2592000` (30 days) |
| `AUTH_IP_MAX_REQUESTS` | Auth requests per client IP per window | `10` |
| `AUTH_IP_WINDOW_SECS` | Per-IP throttling window | `60` |
| `LOGIN_MAX_FAILURES` | Failed sign-ins before per-user lockout | `5` |
| `LOGIN_LOCKOUT_SECS` | Per-user lockout duration | `900` (15 minutes) |
| `PASSWORD_RESET_TTL_SECS` | Password reset token lifetime | `1800` (30 minutes) |
| `PASSWORD_RESET_COOLDOWN_SECS` | Per-user resend cooldown for reset emails | `60` |
| `EMAIL_VERIFICATION_TTL_SECS` | Email verification token lifetime | `86400` (24 hours) |
| `EMAIL_VERIFICATION_COOLDOWN_SECS` | Per-user resend cooldown for verification emails | `60` |
| `SMTP_HOST` | SMTP server hostname; all SMTP variables unset disables password reset and email verification delivery | unset |
| `SMTP_PORT` | SMTP server port | `587` when SMTP is configured |
| `SMTP_TLS` | SMTP TLS mode: `none`, `starttls`, or `tls` | `starttls` when SMTP is configured |
| `SMTP_USERNAME` | Optional SMTP username; must be set together with `SMTP_PASSWORD` | unset |
| `SMTP_PASSWORD` | Optional SMTP password; must be set together with `SMTP_USERNAME` | unset |
| `SMTP_FROM` | Sender mailbox for password reset and email verification emails | required when SMTP is configured |
| `SQLX_OFFLINE` | Build from the committed SQLx query cache (`true`) or compile checked queries against the live database (`false`); `.env.example` sets `false` for local development, while CI, acceptance, and sample-product builds set `true` | `false` |

`backend/.env.example` configures Mailpit for local development. In production, terminate TLS, set `COOKIE_SECURE=true`, point `APP_ORIGIN` at the public HTTPS origin, and configure SMTP for password reset and email verification delivery. Leaving every SMTP variable unset keeps the backend running with a startup warning and `POST /api/auth/password/forgot` and `POST /api/auth/resend-verification` return `503 service_unavailable`; registration still returns `201` and logs the skipped verification email, while password reset with an existing link, email verification with an existing link, and signed-in password change remain available. Partial or invalid SMTP configuration fails startup.

### Monitoring overview

`METRICS_BIND_ADDR` enables the optional internal Prometheus listener and stays disabled unless set; never expose it through the public reverse proxy. The authenticated `GET /api/monitoring/overview` powers the Vietnamese "Giám sát" screen inside `/admin/monitoring`, including computed alerts. See [Monitoring](docs/ARCHITECTURE.md#monitoring) for the contract and alert thresholds, and [Measuring performance](docs/ARCHITECTURE.md#measuring-performance) for the repeatable benchmark workflow.

## 🧪 Checks and acceptance

From the repository root after `bun run setup`, one fast inner-loop command and one full pre-merge command run the local checks. Backend checks need PostgreSQL running and `backend/.env` present (`bun run setup` prepares both); `bun run check` also needs `sqlx-cli` and a reachable database for its SQLx prepare check:

```sh
bun run check:fast
bun run check
```

`bun run check:fast` runs the product-developer inner loop: backend formatting, the backend product test target, and frontend lint, typecheck, and unit tests. `bun run check` runs the full local pre-merge checks: the CI backend and frontend checks plus the SQLx prepare check (needs `sqlx-cli` and a migrated database; on a fresh database run `bun run db:migrate` first), and root tests. Both run steps sequentially, stop at the first failure, name the failing step and command, and exit non-zero. Browser acceptance and the sample product check remain explicit commands (`bun run acceptance`, `bun run sample-product`). See [Checks](docs/ARCHITECTURE.md#checks) for every step and environment detail.

Recorded onboarding and inner-loop benchmark, from the repository root after `bun run setup` with ports 3000 and 5173 free, Docker available, and `sqlx-cli` installed:

```sh
bun run benchmark
bun run benchmark --only inner-loop
bun run benchmark --only onboarding
```

`bun run benchmark` measures warm `bun run check:fast` total and per-step durations (including frontend unit tests) plus onboarding wall-clock on a fresh temporary `git archive` copy of HEAD (setup, `bun run db:migrate`, and `bun run dev` readiness at `/api/health` and the frontend), with UTC date, machine, tool versions, and cold/warm conditions. It never mutates the working tree, remaps the temporary Compose project to allocated free ports, refuses busy ports or existing Compose project resources without touching other projects, and cleans up temporary copies, containers, volumes, networks, processes, and ports even on failure. `--only` selects one section. The first baseline is recorded in [Recorded baseline](docs/agents/quality-bar.md#recorded-baseline); see [Measuring performance](docs/ARCHITECTURE.md#measuring-performance).

Individual backend checks, from `backend/`:

```sh
cd backend
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

SQLx helper commands (need `sqlx-cli`, `backend/.env`, and the development database running):

```sh
bun run db:migrate
bun run db:prepare
bun run db:check
```

`bun run db:migrate` applies `backend/migrations/` using `DATABASE_URL` from the environment or `backend/.env`; `bun run db:prepare` applies migrations then regenerates `backend/.sqlx/`; `bun run db:check` verifies the committed cache. See [SQLx offline cache](docs/ARCHITECTURE.md#sqlx-offline-cache) for failure behavior and cache rules.

Frontend checks:

```sh
cd frontend
bun run lint
bun run typecheck
bun run test
bun run build
```

`bun run test` runs colocated `*.test.ts` unit tests beside pure-logic frontend modules with Bun's built-in runner; `bun run typecheck` runs `tsc -b`.

Dependency audit (from the repository root, after installing `cargo-audit`):

```sh
cargo audit --file backend/Cargo.lock
```

See [Dependencies](docs/ARCHITECTURE.md#dependencies) for the audit policy and exception rules.

Root harness, browser acceptance, and sample product check (after `bun run setup`, plus `bunx playwright install chromium` for acceptance):

```sh
bun run test
bun run acceptance
bun run sample-product
```

`bun run test` runs the root harness tests under `acceptance/` (including the frontend import ownership contract) and the root tooling tests under `scripts/`, including the `bun run benchmark` measurement, formatting, metadata, and cleanup tests and the `bun run init` flag, refusal, generator-contract, and change-scope tests. `bun run acceptance` starts the real PostgreSQL, Mailpit, backend and Vite stack, drives headless Chromium at 390px and 1440px, and writes evidence under `acceptance/artifacts/`. Add `ACCEPTANCE_HEADED=1` to watch the browser. `bun run sample-product` applies the documented forward-only Notes removal plus a generic product feature in a temporary copy, verifies only product-owned files, new migrations, and regenerated SQLx cache changed, and runs the sample product's checks without changing the working tree, including an upgrade of a sample product created from the previous release tag. See [Checks](docs/ARCHITECTURE.md#checks) for the full procedure.

## 📚 Documentation

| Document | Contents |
| --- | --- |
| [docs/FEATURES.md](docs/FEATURES.md) | Feature-by-feature acceptance checklist |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, API contract, operations, security, and domain language |

## 📄 License

This template is licensed under the [Apache License, Version 2.0](LICENSE).
