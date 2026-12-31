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

- 🔐 **Auth & accounts** — email/password sign-up, sign-in, and sign-out with Argon2id hashing and server-side sessions.
- ✉️ **Email lifecycle** — email verification, resend, and password reset over SMTP or local Mailpit, plus signed-in password change.
- 🛡️ **Abuse protection** — per-IP throttling, per-user sign-in lockout, and generic auth errors.
- 👑 **First-run admin** — UI setup creates the protected owner on a fresh database with no default credentials.
- 🧩 **RBAC & admin portal** — built-in and custom roles, fixed permissions, user role assignment, and a separate re-authenticated `/admin` area.
- 🚧 **Safety guards** — protected owner, last `roles:manage` guard, immutable built-in roles, and in-use role deletion protection.
- 📝 **Notes sample** — owner-scoped create, list, and delete feature demonstrating the product boundary.
- 🔒 **Request security** — same-origin and `X-CSRF: 1` checks, `HttpOnly`/`SameSite=Lax` cookies, baseline security response headers, uniform error envelope, and secret-free structured logs.
- 🚀 **Operations** — health and readiness endpoints, startup migrations, an `app-backend migrate` one-shot migration command, graceful shutdown, SQLx offline cache, optional internal Prometheus metrics, and an `app-backend admin grant <email>` recovery command.
- 📦 **Production deployment** — multi-stage backend and Caddy web images, a production Compose stack with one-shot migration, standalone ACME/internal-CA TLS or HTTP-only external-proxy mode, security headers with a production CSP, a Coolify guide, and a Production CI workflow that smoke-tests the images and publishes them to GHCR on `main` and `v*.*.*` tags (see [Production deployment](docs/ARCHITECTURE.md#production-deployment)).
- 📈 **Monitoring** — admin "Giám sát" dashboard with live and windowed HTTP, database, auth, and background-task telemetry plus computed alerts.
- 📦 **Dependency security** — Renovate updates, weekly CI RustSec audits, and CI `bun audit` for the root and frontend lockfiles (see [Dependencies](docs/ARCHITECTURE.md#dependencies)).
- 🧬 **Downstream products** — shared-history adoption, `bun run init` to replace the Notes sample, and merge-based Template updates (see [Downstream products](docs/ARCHITECTURE.md#downstream-products)).
- 🧩 **Feature scaffold** — `bun run feature:new <slug>` generates a complete product slice across backend, migration, test, frontend, and acceptance.
- ✅ **Quality gates** — `bun run check:fast`, `bun run check`, and `bun run benchmark`, plus backend, frontend, root, Playwright browser acceptance, and GitHub Actions CI checks.

Full acceptance checklist in [docs/FEATURES.md](docs/FEATURES.md); architecture, security, monitoring, and API details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 🧱 Tech stack

- **Backend** — Rust 1.94 (edition 2024), Axum 0.8, Tokio, SQLx 0.9, tower-sessions, Argon2id, lettre, tracing.
- **Frontend** — React 19, TypeScript, React Router, Vite 8, Tailwind CSS 4, shadcn/ui (Base UI, Nova preset, Geist, Lucide), Recharts, Oxlint.
- **Database** — PostgreSQL 19 via Docker Compose.
- **Auth & security** — local email/password, server-side sessions, CSRF middleware, permission-aware extractor.
- **Testing** — Cargo tests, frontend Bun unit tests, root Bun harness, Playwright browser acceptance.
- **Tooling** — Bun 1.5.0 (pinned in `package.json`), Lefthook, Commitlint, GitHub Actions.

## 🚀 Quick start

### Requirements

- [Bun](https://bun.sh) matching the `packageManager` pin in `package.json`
- Rust toolchain from `rust-toolchain.toml` with `clippy` and `rustfmt`, at least the `rust-version` in `backend/Cargo.toml`
- Docker with the Docker Compose plugin

Optional tools: `sqlx-cli` 0.9.1 with the `postgres` and `rustls` features (install with `cargo install sqlx-cli --version 0.9.1 --locked --no-default-features --features postgres,rustls`); needed for `bun run init`, `bun run check`, `bun run benchmark` onboarding measurements, `bun run db:migrate`, `bun run db:prepare`, `bun run db:check`, offline cache regeneration, and `bun run sample-product`. Playwright Chromium (for `bun run acceptance` and `bun run production`) and `cargo-watch` (automatic backend reloads during `bun run dev`). `bun run setup` checks the required tools and prints exact install commands for missing optional tools without failing.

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

## 🚢 Production deployment

Build and start the standalone TLS stack from the repository with PostgreSQL 19, a one-shot migration service, the non-root backend, and Caddy serving the built SPA:

```sh
cp .env.production.example .env.production
# replace POSTGRES_PASSWORD and set SITE_ADDRESS, APP_ORIGIN, and optional SMTP
docker compose --env-file .env.production -f compose.production.yaml -f compose.production.standalone.yaml up -d --build
```

Standalone mode publishes configurable host ports 80/443, obtains ACME certificates for a public `SITE_ADDRESS`, uses Caddy's internal CA for `localhost`, redirects HTTP to HTTPS, and sets HSTS on HTTPS responses. PostgreSQL and the backend publish no host ports; `/api/*` is proxied to the backend, `/metrics` returns `404`, and browser routes fall back to `index.html`.

For an external TLS proxy such as Coolify/Traefik, omit the standalone override and set `SITE_ADDRESS=http://:8080`: the web image serves HTTP-only on internal port 8080 with no host port assumed, with the same SPA, `/api/*`, and security headers (no HSTS; the TLS proxy owns it). Set `API_UPSTREAM` when the backend image runs as a separate resource, and include the platform proxy network CIDR in `WEB_TRUSTED_PROXIES` and `TRUSTED_PROXIES`. Use `BACKEND_IMAGE` and `WEB_IMAGE` to point at published images such as `ghcr.io/<owner>/<repo>-backend:<tag>` and `ghcr.io/<owner>/<repo>-web:<tag>`. Stop the production stack with `docker compose --env-file .env.production -f compose.production.yaml down` (add the standalone file when it was used). [Production deployment](docs/ARCHITECTURE.md#production-deployment) documents the environment contract, image names, both modes, security header ownership, and the Coolify step-by-step path.

Run the production smoke test after `bun run setup` and `bunx playwright install chromium`:

```sh
bun run production
```

`bun run production` builds the production images from current source (honoring `BACKEND_IMAGE` and `WEB_IMAGE` when set), allocates free host ports and unused private subnets, writes temporary env files with generated throwaway secrets outside the repository, and runs the standalone TLS and external-proxy HTTP-only stacks under isolated Compose projects. It verifies HTTPS with the internal certificate, the HTTP-to-HTTPS redirect, HSTS, SPA and API security headers/CSP, the setup screen and a `/notes` deep link in headless Chromium with zero console or CSP errors (ignoring only the expected pre-login `/api/auth/me` 401 resource entry), `/api/health` and `/api/ready`, the JSON error envelope on an unknown `/api` path, `/metrics` returning `404`, non-root backend execution, applied migrations, no host-published database or backend ports, HTTP-only external-proxy serving without HSTS or redirect, and trusted-proxy client-IP throttling (separate buckets for forwarded clients and forged `X-Forwarded-For` ignored from an untrusted peer). It removes its containers, volumes, networks, temporary files, and browser processes on success and failure, and never writes `.env.production` or changes the working tree. Requires Docker with Compose and Playwright Chromium (`bunx playwright install chromium`).

`.github/workflows/production.yml` runs `bun run production` on every pull request and every push to `main` and `v*.*.*` tags. On pushes to `main` and tag pushes only, after the smoke passes, it logs in to GHCR with the workflow token and pushes the same built images to `ghcr.io/<lowercase owner>/<lowercase repo>-backend` and `ghcr.io/<lowercase owner>/<lowercase repo>-web`, tagged with the commit SHA plus `main` or the release tag; pull requests never publish. See [Production workflow](docs/ARCHITECTURE.md#production-workflow) for tags and first-time GHCR package and repository settings.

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

To apply database migrations without starting the server, run `cargo run -- migrate` from `backend/` (or `app-backend migrate` with `DATABASE_URL` set); startup migrations remain idempotent.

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
| `TRUSTED_PROXIES` | Comma-separated IPv4/IPv6 addresses and CIDR ranges trusted to supply the client IP through `X-Forwarded-For`; unset or empty ignores forwarding headers | unset |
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

`backend/.env.example` configures Mailpit for local development. In production, terminate TLS with the standalone Caddy stack or an external proxy, set `COOKIE_SECURE=true`, point `APP_ORIGIN` at the public HTTPS origin, configure SMTP for password reset and email verification delivery, and set `TRUSTED_PROXIES` to the reverse proxy addresses or CIDR ranges when a proxy forwards client traffic (leave it unset when clients connect directly). The production stack reads `.env.production` (template in `.env.production.example`: `SITE_ADDRESS`, `APP_ORIGIN`, `API_UPSTREAM`, `WEB_TRUSTED_PROXIES`, host ports, image references, PostgreSQL credentials, `PRODUCTION_SUBNET`, `TRUSTED_PROXIES`, SMTP, and `METRICS_BIND_ADDR`); keep metrics internal-only and never expose `METRICS_BIND_ADDR` through the web proxy. See [Production deployment](docs/ARCHITECTURE.md#production-deployment) for the full contract and Coolify steps. An empty entry or invalid value in `TRUSTED_PROXIES` fails startup naming the setting. Leaving every SMTP variable unset keeps the backend running with a startup warning and `POST /api/auth/password/forgot` and `POST /api/auth/resend-verification` return `503 service_unavailable`; registration still returns `201` and logs the skipped verification email, while password reset with an existing link, email verification with an existing link, and signed-in password change remain available. Partial or invalid SMTP configuration fails startup. The operator commands `app-backend migrate` and `app-backend admin grant <email>` read `DATABASE_URL` from the environment or `backend/.env` and run without starting the HTTP server.

### Monitoring overview

`METRICS_BIND_ADDR` enables the optional internal Prometheus listener and stays disabled unless set; never expose it through the public reverse proxy. The authenticated `GET /api/monitoring/overview` powers the Vietnamese "Giám sát" screen inside `/admin/monitoring`, including computed alerts. See [Monitoring](docs/ARCHITECTURE.md#monitoring) for the contract and alert thresholds, and [Measuring performance](docs/ARCHITECTURE.md#measuring-performance) for the repeatable benchmark workflow.

## 🧪 Checks and acceptance

From the repository root after `bun run setup`, one fast inner-loop command and one full pre-merge command run the local checks. Backend checks need PostgreSQL running and `backend/.env` present (`bun run setup` prepares both); `bun run check` also needs `sqlx-cli` and a reachable database for its SQLx prepare check:

```sh
bun run check:fast
bun run check
```

`bun run check:fast` runs the product-developer inner loop: backend formatting, the backend product test target, and frontend lint, typecheck, and unit tests. `bun run check` runs the full local pre-merge checks: the CI backend and frontend checks plus the SQLx prepare check (needs `sqlx-cli` and a migrated database; on a fresh database run `bun run db:migrate` first), and root tests. Both run steps sequentially, stop at the first failure, name the failing step and command, and exit non-zero. Browser acceptance, the production smoke, and the sample product check remain explicit commands (`bun run acceptance`, `bun run production`, `bun run sample-product`); browser acceptance, the production smoke, and the sample product check also run in CI. See [Checks](docs/ARCHITECTURE.md#checks) for every step and environment detail.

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

Dependency audit (from the repository root, after installing `cargo-audit` and root/frontend dependencies):

```sh
cargo audit --file backend/Cargo.lock
bun audit
bun audit --cwd frontend
```

See [Dependencies](docs/ARCHITECTURE.md#dependencies) for the audit policy, triggers, and exception rules.

Root harness, browser acceptance, production smoke, and sample product check (after `bun run setup`, plus `bunx playwright install chromium` for acceptance and the production smoke):

```sh
bun run test
bun run acceptance
bun run production
bun run sample-product
```

`bun run test` runs the root harness tests under `acceptance/` (including the frontend import ownership contract) and the root tooling tests under `scripts/`, including the `bun run benchmark` measurement, formatting, metadata, and cleanup tests and the `bun run init` flag, refusal, generator-contract, and change-scope tests. `bun run acceptance` starts the real PostgreSQL, Mailpit, backend and Vite stack, drives headless Chromium at 390px and 1440px, and writes evidence under `acceptance/artifacts/`; `.github/workflows/acceptance.yml` runs it on pushes to `main` and pull requests and uploads those artifacts on failure. Add `ACCEPTANCE_HEADED=1` to watch the browser. `bun run production` builds both production modes on isolated ports with generated secrets, verifies TLS, headers, SPA, API, browser SPA rendering, and trusted-proxy throttling, requires Docker and Playwright Chromium, and cleans up everything it starts; `.github/workflows/production.yml` runs it on pull requests, `main`, and `v*.*.*` tags and publishes the smoke-tested images to GHCR on `main` and tag pushes. `bun run sample-product` applies the documented forward-only Notes removal plus a generic product feature in a temporary copy, verifies only product-owned files, new migrations, and regenerated SQLx cache changed, and runs the sample product's checks without changing the working tree, including an upgrade of a sample product created from the previous release tag. See [Checks](docs/ARCHITECTURE.md#checks) for the full procedure.

## 📚 Documentation

| Document | Contents |
| --- | --- |
| [docs/FEATURES.md](docs/FEATURES.md) | Feature-by-feature acceptance checklist |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System architecture, API contract, operations, security, and domain language |

## 📄 License

This template is licensed under the [Apache License, Version 2.0](LICENSE).
