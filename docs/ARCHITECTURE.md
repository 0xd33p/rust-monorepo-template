# Architecture Overview

Notes Starter is a full-stack monorepo with a Rust/Axum API, a React/TypeScript Vite SPA, and PostgreSQL 19. This document is a living map that gives agents and contributors a quick, comprehensive understanding of the codebase for navigation and effective contribution; update it as the system evolves.

> **Scope:** System architecture, API contract, operations, security, domain language, and durable decisions; maintenance rules live in [AGENTS.md](../AGENTS.md#documentation-maintenance).

## Contents

| Section | What it covers |
| --- | --- |
| [1. Project Structure](#1-project-structure) | Repository layout and modules |
| [2. High-Level System Diagram](#2-high-level-system-diagram) | Components and data flow |
| [3. Core Components](#3-core-components) | Frontend, backend, HTTP API contract and errors |
| [4. Data Stores](#4-data-stores) | PostgreSQL schema and migrations |
| [5. External Integrations](#5-external-integrations--apis) | Third-party dependencies |
| [6. Deployment & Infrastructure](#6-deployment--infrastructure) | Configuration, setup, recovery, ownership transfer, CI |
| [7. Security Considerations](#7-security-considerations) | Auth, sessions, CSRF, throttling, RBAC, ownership |
| [8. Development & Testing](#8-development--testing-environment) | Local setup, SQLx cache, acceptance, checks, downstream products, Notes removal |
| [9. Future Considerations](#9-future-considerations--roadmap) | Known gaps and planned work |
| [10. Project Identification](#10-project-identification) | Project metadata |
| [11. Glossary / Acronyms](#11-glossary--acronyms) | Canonical terms and acronyms |
| [12. Architectural Decisions](#12-architectural-decisions) | Durable trade-offs |

## 1. Project Structure

This section maps the repository by architectural layer and major functional area to make navigation and locating relevant files fast.

```text
.
├── backend/                  # Rust/Axum API package (app-backend)
│   ├── src/
│   │   ├── main.rs, lib.rs, app.rs, config.rs, db.rs, state.rs
│   │   ├── error.rs, extract.rs, csrf.rs, security.rs, shutdown.rs, background.rs
│   │   ├── proxy.rs          # Trusted-proxy client IP resolution
│   │   ├── mail.rs           # Mail sending abstraction and SMTP implementation
│   │   ├── cli/              # Operator CLI (`admin grant <email>`, `migrate`)
│   │   ├── features/         # Template features: auth, health, monitoring, rbac, setup
│   │   └── product/          # Product-owned module: routes, permissions, Notes sample
│   ├── migrations/           # SQLx migrations applied on startup and by `migrate`
│   ├── tests/                # HTTP-seam tests against real PostgreSQL; product sample tests under tests/product/
│   ├── .sqlx/                # Committed SQLx offline query cache
│   ├── .env.example          # Committed environment template
│   ├── Dockerfile, .dockerignore # Production backend image (pinned Rust 1.94, SQLx offline cache, non-root runtime)
│   └── Cargo.toml, Cargo.lock
├── frontend/                 # React + TypeScript SPA (Vite, Oxlint, Tailwind CSS 4, shadcn/ui, Recharts)
│   ├── src/
│   │   ├── api/              # Same-origin fetch, CSRF header, error parsing, admin session client
│   │   ├── components/       # CLI-installed shadcn/ui primitives (including Chart/Recharts) and auth blocks (Base UI, Nova preset)
│   │   ├── hooks/            # shadcn sidebar mobile hook
│   │   ├── lib/              # shadcn utility helper
│   │   ├── layout/           # Shared signed-in shell: inset sidebar, site header, user menu, sign-out
│   │   ├── auth/             # Auth screen, return-path and session helpers, error mapping
│   │   ├── setup/            # Vietnamese first-run onboarding screen
│   │   ├── product/          # Product-owned module: routes, home path, branding, auth copy, permission labels, Notes sample
│   │   ├── admin/            # `/admin` login gate, shared-shell layout over the signed-in shell, roles and user-role screens
│   │   ├── monitoring/       # "Giám sát" screen, window selector, shadcn Chart (Recharts) charts, database operations table, 5-second poller
│   │   ├── routing.ts        # Product route registration validation and reserved-path checks
│   │   ├── **/*.test.ts      # Pure-logic unit tests colocated beside their modules (`bun test src`)
│   │   ├── SessionApp.tsx, App.tsx, ProductProvider.tsx, productContext.ts
│   │   ├── documentBranding.ts, main.tsx, index.css
│   ├── public/, index.html
│   ├── vite.config.ts        # /api proxy to 127.0.0.1:3000
│   ├── Dockerfile, .dockerignore # Production web image (pinned Bun 1.5 build, Caddy 2.11 runtime)
│   ├── Caddyfile             # SPA fallback, /api/* proxy, /metrics 404, security headers, TLS or HTTP-only modes
│   └── package.json, tsconfig*.json
├── acceptance/               # Playwright browser journeys and sample-product check
│   ├── run.ts, stack.ts, process.ts, process.test.ts, template-styles.test.ts, commitlint.test.ts
│   ├── frontend-imports/    # Static frontend import contract: scanner, tsconfig/vite aliases, ownership policy
│   ├── sample-product/      # Sample product check: boundary, previous-release merge/upgrade, and runner
│   ├── recording.ts, assertions.ts, api.ts, config.ts, database.ts, mailpit.ts
│   ├── onboarding.ts, onboarding/
│   ├── admin.ts, admin/
│   ├── monitoring.ts, monitoring/
│   ├── journey.ts, main/, ui/
│   ├── product/              # Product-owned acceptance config and sample Notes journeys
│   └── artifacts/            # Ignored result.json, screenshots, traces, videos, logs
├── scripts/                  # Template-owned root tooling: setup/dev/check/benchmark/production entry points, benchmark modules under benchmark/, production smoke modules under production/ (setup, docker, checks, modes), shared helpers, product generator and Notes removal (product/), colocated unit tests
├── docs/
│   ├── ARCHITECTURE.md       # This file
│   ├── FEATURES.md           # Feature acceptance checklist
│   └── agents/               # Issue-tracker, triage, domain, and quality-bar workflow docs
├── compose.yaml              # PostgreSQL 19 and Mailpit development services
├── compose.production.yaml   # Production stack: PostgreSQL, migrate, backend, Caddy web, dedicated network
├── compose.production.standalone.yaml # Standalone host-port override (80/443)
├── .env.production.example   # Production environment template (placeholders, committed)
├── .github/workflows/        # Backend, frontend, browser acceptance, production image smoke and GHCR publish, sample product, dependency audit (Cargo and Bun), and commitlint CI
├── package.json, bun.lock    # Root scripts (setup, dev, check:fast, check, benchmark, acceptance, production, sample-product, test), Bun pin, and commit tooling
├── lefthook.yml, commitlint.config.ts
├── renovate.json             # Automated Cargo, Bun, and GitHub Actions updates
├── .cargo/audit.toml         # RustSec audit configuration and explicit exceptions
├── AGENTS.md
└── README.md
```

## 2. High-Level System Diagram

```mermaid
flowchart LR
    Browser["Browser<br/>React + TypeScript SPA"]
    Proxy["Vite dev server :5173<br/>or production Caddy :443/:8080<br/>same-origin /api"]
    Backend["Axum backend<br/>app-backend :3000"]
    Features["Template features<br/>auth • setup • rbac • health • monitoring"]
    Product["Product module<br/>routes • permissions • notes"]
    Postgres[("PostgreSQL 19<br/>users, setup, RBAC, notes, sessions, throttle")]

    Browser -->|"same-origin HTTP + HttpOnly cookie"| Proxy
    Proxy -->|"/api/*"| Backend
    Backend --> Features
    Backend --> Product
    Features -->|"SQLx queries + sessions"| Postgres
    Product -->|"SQLx queries + sessions"| Postgres
```

In development the browser only calls the Vite origin, and Vite proxies `/api` to the backend. In production the frontend and API share one origin behind a reverse proxy.

## 3. Core Components

### 3.1 Frontend

- **Name:** Notes Starter web app
- **Description:** Vietnamese SPA for auth, first-run onboarding, the product-owned Notes sample, and the `/admin` area. The product module under `frontend/src/product/` registers product routes with required navigation labels, the home path, product name, page title, logo, auth copy, and Vietnamese product permission labels through `defineProductModule`; template code mounts those routes inside shared setup, auth, signed-in layout, and session handling, while session bootstrap returns only the User and permissions and each product page loads its own data. Template permission labels stay template-owned and unlabeled permissions fall back to their description. `/` is a redirect gate with no UI; `/login` and `/register` are separate auth routes; `/notes` is the sample protected Notes workspace. The shared signed-in layout adapted from `sidebar-08` (inset sidebar, collapsible mobile sheet, site header with trigger and page title, user menu) frames every product route and the signed-in `/change-password` route: the sidebar shows the product logo and name, product route labels, and the change-password entry; the user menu shows the signed-in email, change-password, and sign-out. The product area never shows admin navigation. A signed-out visit to a product route redirects to `/login?next=...`; after sign-in only a validated registered product path is restored, otherwise the configured home path. Signed-in visits to `/login`, `/register`, or `/setup` redirect to the configured home path. Setup, login, registration, forgot-password, reset-password, verify-email, change-password, root, and `/admin` paths are reserved and rejected by product route registration. `/login` links to the Vietnamese `/forgot-password` screen, which validates email, disables submission while pending, shows a generic confirmation for known and unknown emails, and maps `503 service_unavailable` to an unavailable message. `/reset-password` reads the token from the URL fragment, handles missing or malformed tokens, validates the new password and its browser-side confirmation, preserves input on errors, and on success navigates to `/login` with a Vietnamese notice; it is available whether the visitor is signed out or signed in. `/verify-email` reads the token from the URL fragment, rejects missing or malformed tokens client-side without a request, calls `POST /api/auth/verify-email`, shows a Vietnamese confirmation, refreshes the signed-in User so the verified state is live and offers a continue link to the product, or offers a sign-in link for signed-out visitors; invalid, expired, or used links show the Vietnamese invalid-link message. The template-owned signed-in layout renders a persistent Vietnamese unverified notice above the route content while the signed-in User has `email_verified: false`, and shows nothing once the User is verified. The notice's resend button calls `POST /api/auth/resend-verification` with the signed-in email, shows a sent confirmation, disables itself for the 60-second cooldown, maps `503 service_unavailable` to the delivery-unavailable message, and maps other failures to a generic error; the notice disappears when verification refreshes the User and stays gone after reload. `/change-password` renders the Vietnamese signed-in change-password screen inside the shared signed-in layout, without a separate header, with current-password, new-password, and confirmation fields, password requirements, browser-side confirmation mismatch handling, ARIA alerts, loading state, a success state explaining that other sessions were signed out, and a link back to the product home; signed-out visits redirect to `/login`. `/admin` is a separate login gate: it accepts a fresh admin sign-in even when the browser is already signed in to Notes, then routes to `/admin/roles`, `/admin/users`, or `/admin/monitoring` by the admin-scoped session permissions (`roles:manage` for roles and users, `monitoring:read` for monitoring, independently). The admin workspace renders inside the same shared signed-in layout with admin-only navigation gated by those permissions and the `Về {product.name}` leave-admin action in the site header; the leave redirect uses the configured home path for every admin regardless of product permissions, and leaving the admin area clears the admin scope before returning home. The product area never shows admin navigation. The monitoring screen loads lazily inside the admin area with a green/warning/critical alert panel, 5m/15m/1h window selector, shadcn Chart (Recharts) history charts, database operations table, auth and background-task panels, and a 5-second poller. Users without `notes:read` see a no-access Notes panel and must enter `/admin` separately if they hold an admin permission.
- **Routes:**

| Route | Behavior |
| --- | --- |
| `/` | Redirect gate: pending setup → `/setup`; signed out → `/login`; signed in → configured product home path (`/notes` sample) |
| `/setup` | First-run onboarding only while setup is pending; completed setup → `/login` or configured home path |
| `/login`, `/register` | Auth screens; signed-in visitors → configured home path; mode switch preserves the query string |
| `/forgot-password` | Reserved Vietnamese forgot-password screen reachable from `/login` while signed out; generic confirmation, loading state, email validation, and unavailable message |
| `/reset-password` | Reserved Vietnamese reset screen reachable from the emailed fragment link whether signed out or signed in; token validation, new password and confirmation with requirements, error states, and success redirect to sign-in |
| `/verify-email` | Reserved Vietnamese verification screen reachable from the emailed fragment link whether signed out or signed in; client-side token validation, verification request, signed-in refresh with a continue link to the product, signed-out sign-in link, and invalid-link state |
| `/change-password` | Reserved Vietnamese change-password screen for a signed-in User inside the shared signed-in layout, without a separate header, which shows the unverified email notice when `email_verified` is false; linked from the sidebar navigation and user menu; signed-out visitors redirect to `/login`; current password, new password and confirmation with requirements, mismatch and error handling, success state explaining other sessions were signed out, and a link back to the product home |
| `/notes` | Sample product route: protected Notes workspace inside the shared signed-in layout, which shows the sidebar product navigation, user menu, and the persistent unverified email notice when `email_verified` is false; signed out → `/login?next=/notes...`; restores its own data with loading, error, no-access, and expired-session states |
| `/admin`, `/admin/*` | Separate admin login gate and admin-scoped screens inside the shared signed-in layout with permission-gated admin navigation |

- **Technologies:** React 19, TypeScript, React Router, Vite 8, Tailwind CSS 4 with `@tailwindcss/vite`, shadcn/ui Base UI components (Nova preset, neutral CSS variables, Geist font, Lucide icons), shadcn Chart (Recharts), Oxlint
- **Design system:** Tailwind CSS v4 with CLI-installed shadcn/ui Base UI components and the shadcn Chart primitive (Recharts), using the upstream CLI defaults. `frontend/components.json` keeps the CLI defaults (`base-nova`, neutral base color, CSS variables, TSX, Lucide, `@/` aliases); `frontend/src/components/` holds the vendored CLI primitives and auth blocks, `frontend/src/hooks/` the sidebar mobile hook, and `frontend/src/layout/` the template-owned shared signed-in shell adapted from `sidebar-08`. `frontend/src/index.css` is the single stylesheet in `frontend/src`: it imports Tailwind, `tw-animate-css`, `shadcn/tailwind.css`, and Geist in CLI default order, then defines the neutral `:root` tokens, dormant `.dark` tokens, and base layer; the root element uses these tokens and the Geist font. `/login` uses the `login-01` card layout, `/register` uses `signup-01`, and forgot-password, reset-password, verify-email, setup, admin login, and session-error share the centered `Card`/`Field`/`Input`/`Button`/`Alert` look. The shared signed-in layout uses the sidebar-08 sidebar, site header, breadcrumb, and user menu; `/change-password`, the verification notice, and the Notes screens use shadcn `Card`/`Field`/`Input`/`Textarea`/`Button`/`Alert`/`Separator` and Tailwind. The admin workspace uses the shared signed-in layout with permission-gated admin navigation and shadcn `Card`/`Table`/`Badge`/`Checkbox`/`Field`/`Input`/`Button`/`Alert` and Tailwind. Monitoring uses shadcn `Card`, `Alert`, `Badge`, `Table`, `Button`, and `Chart` (Recharts) with Tailwind for its panels, tables, controls, and five history charts. Vendored shadcn files (`sidebar.tsx`, `use-mobile.ts`) keep their upstream effects; template-authored React code stays effect-free. The static import contract under `acceptance/frontend-imports/` resolves relative specifiers and `tsconfig`/Vite aliases and enforces that template-owned files outside `frontend/src/product/` import product-owned modules only through `frontend/src/product/index.ts` and `frontend/src/productContext.ts`, and that shadcn primitives under `frontend/src/components/ui/` import only utilities, hooks, other primitives, and packages. Current screen coverage and acceptance criteria live in [FEATURES.md](FEATURES.md).
- **Deployment:** static production build served same-origin by the Caddy web image (`frontend/Dockerfile`, `frontend/Caddyfile`) with `/api/*` proxied to the backend; the proxy falls back to `index.html` for browser routes such as `/setup`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/change-password`, `/notes`, `/admin`, and `/admin/*`; supports standalone automatic TLS and HTTP-only external-proxy mode (see [Production deployment](#production-deployment))

### 3.2 Backend API

- **Name:** `app-backend`
- **Description:** Axum JSON API under `/api`. Hands requests through CSRF, session/auth, rate limiting, and permission extraction before feature handlers. Unknown routes return the shared error envelope; unsupported methods return `405 method_not_allowed`.
- **Technologies:** Rust 1.94 (edition 2024), Axum 0.8, Tokio, SQLx 0.9, `axum-login`, `tower-sessions`, Argon2id, `lettre` SMTP, SHA-256 reset and verification token hashing, tracing
- **Deployment:** single backend process with PostgreSQL and optional SMTP; production image `backend/Dockerfile` runs non-root with CA certificates and the `app-backend migrate`/`admin grant` CLI, listens on internal port 3000 with no published host port, and leaves TLS termination to Caddy or an external proxy (see [Production deployment](#production-deployment))

| Module | Responsibility |
| --- | --- |
| `features/auth` | Registration, sign-in, admin portal session re-authentication, password policy, password reset email requests and token consumption, email verification email issuance, resend, and token consumption, signed-in password change, sessions, throttling, `me`, logout |
| `mail` | Template-owned mail abstraction with SMTP implementation and injectable test sender |
| `features/setup` | Setup status, token validation, admin onboarding |
| `product` | Product-owned module registering product routes, permissions, and database operation names; mounts the sample Notes feature inside the shared session, CSRF, error, and telemetry layers |
| `features/rbac` | Template permission definitions, combined closed catalogue, extractor, effective permissions, role and user-role management |
| `features/health` | `GET /api/health` and `GET /api/ready` |
| `features/monitoring` | Per-instance Prometheus registry, HTTP, auth-event, database pool and operation, and background-task telemetry, shared database-operation timing helper, internal `/metrics` listener router, bounded history sampler, computed alert evaluation, and authenticated windowed overview API |
| `cli` | Operator subcommands that run without the HTTP server |

### 3.3 HTTP API Contract

All endpoints live under `/api`. The browser calls the API same-origin with the session cookie; Vite proxies `/api` to the backend in development.

#### Conventions

- **Resources:** collections use plural nouns (`/notes`, `/roles`, `/users`); HTTP verbs carry the action. JSON fields use `snake_case`.
- **Authentication:** opaque server-side session cookie. `GET /api/auth/me` returns the signed-in User and effective permissions. Auth responses expose `email_verified` derived from `users.email_verified_at` and never expose the internal `password_version`.
- **Authorization:** permission checks run before body or path validation. Permissions gate the verb only; every Note query remains owner-scoped.
- **CSRF:** unsafe methods (`POST`, `PUT`, `DELETE`, …) require a same-origin `Origin` (or fallback `Referer`), reject cross-site `Sec-Fetch-Site`, and require `X-CSRF: 1`. Failure returns `403 csrf_failed`.
- **Rate limiting:** all `/api/auth/*` and `/api/setup/*` routes, including password forgot, reset, change, email verification, and verification resend, are throttled per client IP and may return `429 rate_limited`. Consecutive failed sign-ins and wrong current-password attempts also trigger a persisted per-User lockout.
- **Content type:** requests and responses are JSON. Malformed or unreadable JSON returns `400 bad_request`.
- **Routing metadata:** unknown API routes return `404 not_found`; unsupported methods on known routes return `405 method_not_allowed`.
- **Security headers:** every API response carries the baseline security response headers defined under [Request security](#request-security); the backend does not set HSTS.

#### Error contract

All errors use one envelope:

```json
{
  "error": {
    "code": "validation_error",
    "message": "The request contains invalid fields.",
    "field": "email"
  }
}
```

| Field | Presence | Meaning |
| --- | --- | --- |
| `error.code` | Always | Stable machine-readable `snake_case` identifier from the error catalogue. Clients branch on this value, not on `message`. |
| `error.message` | Always | Stable English developer-facing summary. The Vietnamese UI maps codes to interface copy. |
| `error.field` | Only on field-level errors | Rejected input identifier (`email`, `password`, `current_password`, `new_password`, `token`, `title`, `body`, `name`, `permissions`, `role_ids`, `window`). |

Error responses never return `200`, never expose stack traces or database details, and keep internal failures behind `500 internal_error`. The envelope follows common API error practice (RFC 9457 / Google AIP-193 / Stripe-style errors): correct HTTP status semantics, one response shape across every endpoint, a stable machine code, a human-readable message, and a structured field locator. It intentionally keeps the project's `{ "error": ... }` envelope instead of `application/problem+json` so the frontend and API share one contract.

Validation precedence is fixed: CSRF (`csrf_failed`) → session (`unauthorized`) → permission (`forbidden`) → request parsing (`bad_request` / `validation_error`) → resource existence and business guards (`not_found` / conflicts).

#### Endpoints

**Health**

| Method | Path | Access | Request → Success | Notes and errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/health` | Public | — → `200 {"status":"ok"}` | Liveness check; never touches PostgreSQL |
| `GET` | `/api/ready` | Public | — → `200 {"status":"ok"}` | Reads PostgreSQL; `503 service_unavailable` when the check fails |

**Setup**

| Method | Path | Access | Request → Success | Notes and errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/setup/status` | Public, rate-limited | — → `200 {"required":bool}` | Always `Cache-Control: no-store`; `429 rate_limited` |
| `POST` | `/api/setup/admin` | Public, rate-limited | `{"email","password"}` → `201 User` | Creates the first admin with the built-in `admin` role, records the protected owner, completes setup and signs the admin in. `409 setup_completed`, `409 email_taken` (`field: "email"`), `422 validation_error` (`field: "email"` or `"password"`), `429 rate_limited` |

**Auth**

| Method | Path | Access | Request → Success | Notes and errors |
| --- | --- | --- | --- | --- |
| `POST` | `/api/auth/register` | Public, rate-limited | `{"email","password"}` → `201 User` | Inserts an unverified User (`email_verified_at` null, `email_verified: false`), assigns the built-in `member` role in one transaction, and starts a session. When SMTP is configured, stores one verification token hash for the User and sends a Vietnamese fragment link asynchronously; when SMTP is unset, registration still returns `201` and logs the skipped delivery. `409 email_taken` (`field: "email"`), `422 validation_error` (`field: "email"` or `"password"`), `429 rate_limited` |
| `POST` | `/api/auth/login` | Public, rate-limited | `{"email","password"}` → `200 User` | Starts a new session with a rotated id for verified and unverified Users alike (`email_verified` reports the state). Unknown email and wrong password both return `401 invalid_credentials`; throttling or lockout returns `429 rate_limited` |
| `POST` | `/api/auth/password/forgot` | Public, rate-limited | `{"email"}` → `204` | Normalizes email; invalid syntax returns `422 validation_error` (`field: "email"`). Returns the same empty `204` for existing and unknown emails, cooldown suppression, and async delivery failure; `503 service_unavailable` when SMTP is not configured; `429 rate_limited` |
| `POST` | `/api/auth/password/reset` | Public, rate-limited | `{"token","new_password"}` → `204` | Validates the new password policy before consuming the token (`422 validation_error`, `field: "new_password"`, leaves the token usable). Atomically consumes an unexpired token by its stored hash, updates the User's Argon2id hash, increments `password_version` so every pre-existing Notes and admin-scoped session returns `401 unauthorized` on its next request, deletes all reset tokens for the User, clears the sign-in lockout, and returns an empty `204` without creating a session. Invalid, expired, used, malformed, or unknown tokens return `400 invalid_reset_token` (`field: "token"`); `429 rate_limited` |
| `POST` | `/api/auth/verify-email` | Public, session optional, rate-limited | `{"token"}` → `204` | Missing or malformed token returns `422 validation_error` (`field: "token"`); expired, unknown, or already-consumed tokens return `400 invalid_verification_token` (`field: "token"`) without changing any User. Success atomically consumes the unexpired token by its stored SHA-256 hash and sets `email_verified_at` in one transaction, leaving any existing session usable so `GET /api/auth/me` then reports `email_verified: true`; `429 rate_limited` |
| `POST` | `/api/auth/resend-verification` | Public, rate-limited | `{"email"}` → `204` | Normalizes email; malformed or missing email returns `422 validation_error` (`field: "email"`). Returns the same empty `204` for unknown emails, already verified Users, unverified Users within the 60-second resend cooldown, and async delivery failure. An eligible unverified User replaces its single token row with a new 24-hour SHA-256 hash and sends the Vietnamese verification email asynchronously. `503 service_unavailable` when SMTP is not configured, checked before any User lookup; `429 rate_limited` |
| `POST` | `/api/auth/password/change` | Signed-in, rate-limited | `{"current_password","new_password"}` → `204` | Validates the new password policy (`422 validation_error`, `field: "new_password"`). A wrong current password returns `400 invalid_current_password` (`field: "current_password"`), changes nothing else, and records a failure in the persisted per-User sign-in lockout; attempts while locked return `429 rate_limited`. Success verifies the current password with Argon2id off the async thread, updates the password hash, increments `password_version`, updates only the current session's stored version so it stays signed in with its admin scope, clears the sign-in lockout, deletes all reset tokens for the User, and returns an empty `204`; every other session for the User returns `401 unauthorized` on its next request. No session returns `401 unauthorized`; `429 rate_limited` |
| `GET` | `/api/auth/me` | Signed-in | — → `200 {"id","email","created_at","email_verified","permissions":[...]}` | `email_verified` reflects `email_verified_at`; `permissions` is sorted effective permission codes; `401 unauthorized` |
| `POST` | `/api/auth/logout` | Signed-in | — → `204` | Revokes only the current server-side session and clears the cookie; `401 unauthorized` |
| `POST` | `/api/admin/session` | Public, rate-limited | `{"email","password"}` → `200 {"id","email","created_at","email_verified","permissions":[...]}` | Fresh admin sign-in: authenticates credentials, requires `roles:manage` or `monitoring:read` (`403 forbidden` otherwise without replacing an existing Notes session), replaces the session, rotates its id, and marks it admin-scoped. `401 invalid_credentials`, `429 rate_limited` |
| `GET` | `/api/admin/session` | Signed-in + admin scope | — → `200 {"id","email","created_at","email_verified","permissions":[...]}` | Returns the admin-scoped session User and sorted permissions; `401 unauthorized` without a session or admin scope, `403 forbidden` if the scope remains but admin permissions were revoked |
| `DELETE` | `/api/admin/session` | Signed-in + admin scope | — → `204` | Clears only the admin scope and keeps the Notes session active; `401 unauthorized` without a session or admin scope |

`User` is `{id, email, created_at, email_verified}`; auth session endpoints add sorted `permissions`.

**Notes**

| Method | Path | Access | Request → Success | Notes and errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/notes` | Signed-in + `notes:read` | — → `200 [Note, ...]` | Own Notes newest first; empty list is `[]` |
| `POST` | `/api/notes` | Signed-in + `notes:create` | `{"title","body"}` → `201 Note` | Title is trimmed to 1–120 characters; body may be empty and is at most 10,000 characters. `422 validation_error` (`field: "title"` or `"body"`) |
| `DELETE` | `/api/notes/{id}` | Signed-in + `notes:delete` | — → `204` | Missing Note or another User's Note returns `404 not_found`; invalid UUID returns `400 bad_request` |

`Note` is `{id, title, body, created_at}`. Guarded routes add `401 unauthorized` and `403 forbidden`.

**RBAC**

RBAC endpoints require a signed-in User with `roles:manage` and an admin-scoped session created by `POST /api/admin/session`. Anonymous callers and normal Notes sessions without admin scope get `401 unauthorized`; callers without `roles:manage` get `403 forbidden` before input or path validation (permission is checked before admin scope).

| Method | Path | Request → Success | Notes and errors |
| --- | --- | --- | --- |
| `GET` | `/api/permissions` | — → `200 [{"code","description"}, ...]` | Fixed catalogue, sorted |
| `GET` | `/api/roles` | — → `200 [Role, ...]` | Built-in roles have `key` `admin` or `member`; custom roles have `key: null`; permissions are sorted |
| `POST` | `/api/roles` | `{"name","permissions"}` → `201 Role` | Trimmed, case-insensitively unique name 1–64 characters; catalogue-only permissions. `422 validation_error` (`field: "name"` or `"permissions"`), `409 role_name_taken` (`field: "name"`) |
| `PUT` | `/api/roles/{id}` | `{"name","permissions"}` → `200 Role` | Replaces a custom role. `400 bad_request`, `404 not_found`, `409 builtin_role_immutable`, `409 role_name_taken`, `409 protected_owner`, `409 last_admin_required`, `422 validation_error` |
| `DELETE` | `/api/roles/{id}` | — → `204` | Deletes an unassigned custom role. `400 bad_request`, `404 not_found`, `409 builtin_role_immutable`, `409 role_in_use` |
| `GET` | `/api/users?email=` | Query `email` (1–254 characters after trim) → `200 [UserSummary, ...]` | Case-insensitive substring search; `422 validation_error` (`field: "email"`); no matches is `[]` |
| `PUT` | `/api/users/{id}/roles` | `{"role_ids":[uuid, ...]}` → `200 UserSummary` | Replaces assignments transactionally. `400 bad_request`, `404 not_found`, `409 protected_owner`, `409 last_admin_required`, `422 validation_error` (`field: "role_ids"`) |
| `DELETE` | `/api/users/{id}` | — → no success response | User deletion is not exposed. Owner returns `409 protected_owner`; every other User returns `404 not_found`; invalid UUID returns `400 bad_request` |

`Role` is `{id, key, name, permissions, created_at}` and `UserSummary` is `{id, email, created_at, role_ids, is_owner}`.

**Monitoring**

| Method | Path | Access | Request → Success | Notes and errors |
| --- | --- | --- | --- | --- |
| `GET` | `/api/monitoring/overview?window=5m\|15m\|1h` | Signed-in + admin scope + `monitoring:read` | Optional query `window` (default `5m`) → `200 Overview` | Live snapshot plus windowed KPIs, sampled series, and computed alerts; `Cache-Control: no-store`. Invalid `window` returns `422 validation_error` (`field: "window"`). Anonymous and normal Notes sessions without admin scope return `401 unauthorized`; callers without `monitoring:read` return `403 forbidden` before query or input checks even with `roles:manage` |

`Overview` is `{collected_at, window, service:{status,version,uptime_seconds,database_ready}, http:{request_rate,latency_ms:{p50,p95,p99},rate_5xx,in_flight_requests,count_429}, window_kpis:{request_rate,latency_ms:{p50,p95,p99},rate_5xx,in_flight_requests,count_429}, series:[{timestamp,request_rate,latency_ms:{p50,p95,p99},rate_5xx,in_flight_requests,count_429,cpu_percent,resident_memory_bytes,pool_utilization}], process:{cpu_percent,resident_memory_bytes,threads,open_fds}, database:{pool:{size,idle,active,max},operations:[{operation,requests,latency_ms:{p50,p95,p99},errors}]}, endpoints:[{method,route,requests,p95_latency_ms,rate_5xx,count_429}], auth:{sign_in_success,sign_in_failure,sign_in_lockout,rate_limited,registration,setup_completed,csrf_rejected}, background_tasks:[{name,status,last_success_at,last_duration_ms,consecutive_failures}], alerts:[{code,severity,task}]}`. `http` is the live snapshot since startup; `window_kpis` summarizes the selected window (window requests divided by window duration); `series` contains sampled points inside that window; `pool_utilization` is a 0–1 ratio. Process fields, `database.pool`, and their series counterparts are nullable when the platform or instance cannot report them; `database.operations` lists the fixed database-operation vocabulary with observed counts and latency percentiles; endpoint routes are normalized templates; health, readiness, metrics, and monitoring traffic are excluded; `background_tasks` reports `session_cleanup` as `pending` before its first cycle, then `healthy` or `error` with nullable timestamps and durations; `alerts` contains fixed alert codes with `warning` or `critical` severity and an optional fixed task name; responses carry no PII or Note content.

#### Error catalogue

Every value returned in `error.code` is listed here. Any endpoint can return `500 internal_error` for an unexpected server failure; unsafe endpoints can also return `400 bad_request` for malformed JSON and `403 csrf_failed`; guarded endpoints can also return `401 unauthorized` and `403 forbidden`.

| HTTP | `code` | `message` | `field` | When returned |
| --- | --- | --- | --- | --- |
| 400 | `bad_request` | The request is invalid. | — | Malformed JSON or an invalid path UUID |
| 400 | `invalid_current_password` | The current password is incorrect. | `current_password` | Wrong current password on signed-in password change |
| 400 | `invalid_reset_token` | The reset token is invalid or has expired. | `token` | Invalid, expired, used, malformed, or unknown password reset token |
| 400 | `invalid_verification_token` | The verification token is invalid or has expired. | `token` | Expired, used, or unknown email verification token |
| 401 | `invalid_credentials` | The email or password is incorrect. | — | Unknown email or wrong password on sign-in (same response for both) |
| 401 | `unauthorized` | Authentication is required. | — | Missing, expired, revoked or invalid session |
| 403 | `csrf_failed` | The request could not be verified. | — | Unsafe request fails origin, `Sec-Fetch-Site` or `X-CSRF: 1` checks |
| 403 | `forbidden` | You do not have permission to perform this action. | — | Signed-in User lacks the required `notes:*`, `roles:manage`, or `monitoring:read` permission |
| 404 | `not_found` | The requested resource was not found. | — | Unknown route, missing resource, another User's Note, or non-owner User deletion target |
| 405 | `method_not_allowed` | The request method is not supported for this route. | — | Known route called with an unsupported HTTP method |
| 409 | `builtin_role_immutable` | Built-in roles cannot be modified or deleted. | — | Update or delete targets the built-in `admin` or `member` role |
| 409 | `email_taken` | A user with this email already exists. | `email` | Registration or setup email already exists after normalization |
| 409 | `last_admin_required` | At least one user must retain roles:manage. | — | Role edit or User role replacement would remove the final `roles:manage` holder |
| 409 | `protected_owner` | The protected owner cannot be demoted or deleted. | — | Owner role replacement or role edit drops the owner's final `roles:manage`; or deletion targets the owner |
| 409 | `role_in_use` | The role is still assigned to a user. | — | Deleting a role still assigned to a User |
| 409 | `role_name_taken` | A role with this name already exists. | `name` | Custom role name conflicts case-insensitively |
| 409 | `setup_completed` | Setup has already been completed. | — | Replayed setup request or concurrent setup already won |
| 422 | `validation_error` | The request contains invalid fields. | input field | Invalid registration/setup/forgot-password/resend-verification email or password, reset/change new password, missing or malformed email verification token, Note title/body, role name/permissions, User search query, role ids, or monitoring window |
| 429 | `rate_limited` | Too many attempts. Please try again later. | — | Per-IP throttle, per-User sign-in lockout, or password change while locked |
| 500 | `internal_error` | An unexpected error occurred. | — | Unexpected database, hashing, token, session or other server failure |
| 503 | `service_unavailable` | The service is temporarily unavailable. | — | `GET /api/ready` database check fails, or `POST /api/auth/password/forgot` and `POST /api/auth/resend-verification` when SMTP email delivery is not configured |

#### Validation fields

| `field` | Endpoints | Meaning |
| --- | --- | --- |
| `email` | `POST /api/auth/register`, `POST /api/setup/admin`, `POST /api/auth/password/forgot`, `POST /api/auth/resend-verification`, `GET /api/users`, `409 email_taken` | Invalid email or blank/overlong User search query |
| `password` | `POST /api/auth/register`, `POST /api/setup/admin` | Password fails the 15–128 character policy or common-password check |
| `current_password` | `POST /api/auth/password/change`, `400 invalid_current_password` | Current password does not match the signed-in User's password |
| `new_password` | `POST /api/auth/password/reset`, `POST /api/auth/password/change` | New password fails the 15–128 character policy or common-password check before the token is consumed |
| `token` | `POST /api/auth/password/reset`, `POST /api/auth/verify-email`, `400 invalid_reset_token`, `400 invalid_verification_token` | Reset token is invalid, expired, used, malformed, or unknown; email verification token is missing or malformed (`422`), or expired, used, or unknown (`400`) |
| `title` | `POST /api/notes` | Title is empty after trim or longer than 120 characters |
| `body` | `POST /api/notes` | Body is longer than 10,000 characters |
| `name` | `POST /api/roles`, `PUT /api/roles/{id}`, `409 role_name_taken` | Role name is empty after trim, longer than 64 characters, or already taken |
| `permissions` | `POST /api/roles`, `PUT /api/roles/{id}` | Permission list contains an unknown code or invalid shape |
| `role_ids` | `PUT /api/users/{id}/roles` | Role id list is malformed or contains invalid identifiers |
| `window` | `GET /api/monitoring/overview` | Window is not one of `5m`, `15m`, or `1h` |

## 4. Data Stores

### 4.1. PostgreSQL 19

- **Name:** Primary application database
- **Type:** PostgreSQL 19, run locally through Docker Compose
- **Purpose:** Domain data, authentication, RBAC, setup state, sessions, sign-in throttling, password reset tokens, and email verification tokens
- **Key schemas/collections:** `users`, `instance_setup`, `roles`, `permissions`, `role_permissions`, `user_roles`, `notes`, `login_throttle`, `password_reset_tokens`, `email_verification_tokens`, `tower_sessions.session`
- **Migrations:** SQLx migrations applied on backend startup and by `app-backend migrate`; startup migration and `migrate` are idempotent, and published migrations are append-only (see [Downstream products](#downstream-products))
- **Schema facts:** built-in roles are protected by database triggers; custom role names are unique case-insensitively; `instance_setup.owner_user_id` uses `ON DELETE RESTRICT`; `users.password_version` is a positive integer defaulting to `1` (existing Users are backfilled with `1`) and is incremented only in the same transaction as a password update by reset or change; `users.email_verified_at` is nullable and is the single source of truth for verification (NULL means unverified, a timestamp means verified), pre-existing Users are backfilled with `created_at`, registration inserts it NULL, setup inserts it set, and successful verification sets it; `password_reset_tokens` and `email_verification_tokens` each store one row per User keyed by `user_id` with only a unique 64-character SHA-256 token hash with creation and expiry timestamps (`expires_at > created_at`), cascade when the User is deleted, and are consumed on use; password reset tokens are cleared by successful reset or change, verification tokens are replaced in place by an eligible resend after the cooldown, and verification tokens are deleted by successful verification

SQLx queries in feature code are compile-time checked. Local development compiles them against the live development database (`SQLX_OFFLINE=false` in `backend/.env.example`); CI, acceptance, and sample-product builds set `SQLX_OFFLINE=true` and use the committed offline cache in `backend/.sqlx/` (see [SQLx offline cache](#sqlx-offline-cache)).

## 5. External Integrations / APIs

| Field | Value |
| --- | --- |
| Service Name | Optional SMTP server (Mailpit in local development) |
| Purpose | Password reset and email verification email delivery only; unset SMTP disables it without preventing startup, registration still succeeds while logging the skipped verification email, resend returns `503`, and reset with an existing link, verification with an existing link, and signed-in password change remain available |
| Integration Method | Async SMTP via `lettre` configured with `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM` |

The starter uses local email/password auth, owns its frontend and API on one origin, disables cross-origin CORS, and has no other external services (no OIDC, social login, payments, or analytics).

## 6. Deployment & Infrastructure

| Field | Value |
| --- | --- |
| Cloud Provider | Provider-agnostic; local PostgreSQL 19 via Docker Compose, production host or platform with Caddy or an external TLS proxy (for example Coolify/Traefik) |
| Key Services Used | Axum backend process, static frontend build served by the Caddy web image behind the same-origin proxy, PostgreSQL 19, production Compose stack, GitHub Actions |
| CI/CD Pipeline | GitHub Actions runs backend checks against PostgreSQL 19, frontend lint, typecheck, unit tests, production build, root harness checks, browser acceptance with failure artifacts, production image build and smoke with GHCR publishing on `main` and `v*.*.*` tags, sample product check, dependency audit (Cargo and root/frontend Bun lockfiles), and commitlint; `bun run check` runs those backend and frontend checks locally plus the SQLx prepare check; Lefthook validates commit messages locally |
| Monitoring & Logging | Structured `tracing` request logs (method, path, status, latency; secrets omitted), `GET /api/health` liveness, `GET /api/ready` readiness, optional internal Prometheus metrics, and the authenticated `GET /api/monitoring/overview` snapshot with computed alerts for the "Giám sát" screen (see [Monitoring](#monitoring)) |

### Configuration

Backend configuration comes from environment variables (`backend/.env` in development; `backend/.env.example` is committed). Key values: `BIND_ADDR`, `DATABASE_URL`, `APP_ORIGIN`, `COOKIE_SECURE`, `LOG_FILTER`, session timeouts, auth throttling/lockout settings, trusted proxy addresses (`TRUSTED_PROXIES`; comma-separated IPv4/IPv6 addresses and CIDR ranges with whitespace trimmed, empty by default so forwarding headers are ignored, and any empty or invalid entry fails startup naming the setting), password reset TTL/cooldown (`PASSWORD_RESET_TTL_SECS`, `PASSWORD_RESET_COOLDOWN_SECS`), email verification TTL/cooldown (`EMAIL_VERIFICATION_TTL_SECS`, `EMAIL_VERIFICATION_COOLDOWN_SECS`; defaults 86400 and 60 seconds), optional `SMTP_*` settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`), optional `METRICS_BIND_ADDR`, and `SQLX_OFFLINE`. SMTP is disabled when every `SMTP_*` variable is absent (startup logs a warning, forgot-password and resend-verification return `503`; registration still returns `201` and logs the skipped verification email), while reset with an existing link, verification with an existing link, and signed-in password change remain available; partial or invalid SMTP configuration fails startup; username and password must be set together. The operator CLI commands `app-backend migrate` and `app-backend admin grant <email>` read `DATABASE_URL` from the environment or `backend/.env` and run without starting the HTTP server. The full table lives in [README.md](../README.md#-configuration). Production stack variables, modes, and secrets live under [Production deployment](#production-deployment).

### Production deployment

Reproducible production artifacts live beside the development stack: `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/Caddyfile`, `compose.production.yaml`, `compose.production.standalone.yaml`, and `.env.production.example`. Images never bake secrets, and PostgreSQL and the backend never publish host ports.

| Artifact | Behavior |
| --- | --- |
| `backend/Dockerfile` | Multi-stage build on `rust:1.94-slim-bookworm` with `SQLX_OFFLINE=true` against the committed `backend/.sqlx`; runtime `debian:bookworm-slim` with CA certificates (SMTP TLS) and `curl` for healthchecks, non-root user `10001:10001`, `ENTRYPOINT ["app-backend"]`, default `BIND_ADDR=0.0.0.0:3000`, exposing 3000. The same image runs the server, `app-backend migrate`, and `app-backend admin grant`. |
| `frontend/Dockerfile` | Multi-stage build on `oven/bun:1.5.0-slim` (`bun install --frozen-lockfile`, `bun run build`) and `caddy:2.11.9-alpine` serving the built SPA from `/srv` with `frontend/Caddyfile`. |
| `frontend/Caddyfile` | Serves the SPA with `index.html` fallback for browser routes, proxies only `/api/*` to `API_UPSTREAM`, returns `404` for `/metrics` and `/metrics/*`, and adds security headers to SPA responses. `SITE_ADDRESS` selects the mode: a hostname runs standalone automatic HTTPS (ACME for a public name, internal CA for `localhost`, HTTP-to-HTTPS redirect, HSTS on HTTPS); `http://:8080` runs HTTP-only external-proxy mode (no ACME, no TLS redirect, no HSTS, no host port assumed). |
| `compose.production.yaml` | Project `app-production` (`COMPOSE_PROJECT_NAME` override) with PostgreSQL 19 (named volume, healthcheck, no host port), one-shot `migrate` service using the backend image (`app-backend migrate`, depends on healthy PostgreSQL, restart no), backend (depends on healthy PostgreSQL and completed migrate, healthcheck, `restart: unless-stopped`, graceful stop, no host port), web (depends on healthy backend, Caddy `/data` and `/config` volumes, admin-API healthcheck), and a dedicated `app` network with deterministic `${PRODUCTION_SUBNET:-172.31.240.0/24}`. |
| `compose.production.standalone.yaml` | Override publishing `${HTTP_PORT:-80}:80` and `${HTTPS_PORT:-443}:443` for web in standalone mode; omit it for external-proxy deployments. |

Local builds tag `${BACKEND_IMAGE:-app-backend:local}` and `${WEB_IMAGE:-app-web:local}`; the `backend` service declares the shared backend image build and `migrate` reuses that same image. Published images use `ghcr.io/<owner>/<repo>-backend:<tag>` and `ghcr.io/<owner>/<repo>-web:<tag>`; set `BACKEND_IMAGE` and `WEB_IMAGE` to those references to deploy published images. Build from source with `docker compose --env-file .env.production -f compose.production.yaml build` (or `up -d --build`); deploy published images with `docker compose --env-file .env.production -f compose.production.yaml pull` followed by `up -d` without `--build`. `.env.production` is gitignored; `.env.production.example` documents placeholders (including an empty required `POSTGRES_PASSWORD`) and is committed.

#### Production environment contract

Required values fail fast through Compose `${VAR:?}` interpolation before any container starts. Optional backend tuning variables (`SESSION_IDLE_TIMEOUT_SECS`, `SESSION_ABSOLUTE_TIMEOUT_SECS`, `AUTH_IP_MAX_REQUESTS`, `AUTH_IP_WINDOW_SECS`, `LOGIN_MAX_FAILURES`, `LOGIN_LOCKOUT_SECS`, `PASSWORD_RESET_TTL_SECS`, `PASSWORD_RESET_COOLDOWN_SECS`, `EMAIL_VERIFICATION_TTL_SECS`, `EMAIL_VERIFICATION_COOLDOWN_SECS`) fall back to the defaults in [README.md](../README.md#-configuration).

| Variable | Service | Purpose and default |
| --- | --- | --- |
| `SITE_ADDRESS` | web | Required. Standalone hostname (`localhost` uses the internal CA, a public DNS name uses ACME) or `http://:8080` for HTTP-only external-proxy mode. |
| `APP_ORIGIN` | backend | Required. Public HTTPS origin matching the served browser origin, for example `https://notes.example.com`; used by CSRF checks and email links. |
| `COOKIE_SECURE` | backend | Defaults to `true`; keep `true` behind TLS. |
| `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PASSWORD` | postgres/migrate/backend | Required for the Compose PostgreSQL service; Compose builds `DATABASE_URL=postgres://<user>:<password>@postgres:5432/<db>`. Use a URL-safe password (letters, digits, `-`, `_`, `.`, `~`) or percent-encode it. When the backend image runs directly on a platform with an external PostgreSQL, set `DATABASE_URL` in that component instead. |
| `TRUSTED_PROXIES` | backend | Required. Comma-separated IPv4/IPv6 addresses or CIDRs allowed to supply client IP via `X-Forwarded-For`. Standalone uses the Compose app subnet (`172.31.240.0/24` by default); external-proxy mode adds the platform proxy network CIDR alongside the Compose subnet. |
| `API_UPSTREAM` | web | Backend upstream for `/api/*`; defaults to `http://backend:3000`. Set the backend internal address when the images run as separate resources. |
| `WEB_TRUSTED_PROXIES` | web | Defaults to `127.0.0.1/32`. Space-separated CIDRs Caddy trusts for `X-Forwarded-For` (parsed right-to-left with `trusted_proxies_strict`); external proxy mode sets the platform proxy network CIDR. |
| `HTTP_PORT`, `HTTPS_PORT` | standalone override | Default `80` and `443`; host ports mapped to web in standalone mode only. |
| `BACKEND_IMAGE`, `WEB_IMAGE` | migrate/backend/web | Default `app-backend:local` and `app-web:local`; set published references such as `ghcr.io/<owner>/<repo>-backend:<tag>` and `ghcr.io/<owner>/<repo>-web:<tag>`. |
| `PRODUCTION_SUBNET` | network | Default `172.31.240.0/24`; change together with `TRUSTED_PROXIES` if it conflicts with a host or platform network. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_TLS`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM` | backend | Optional; leave every `SMTP_*` empty to disable email delivery, or configure all per [Configuration](#configuration). |
| `METRICS_BIND_ADDR` | backend | Optional internal Prometheus listener; leave empty to disable and never expose it through the public proxy. Caddy returns `404` for `/metrics`. |
| `LOG_FILTER`, `COMPOSE_PROJECT_NAME` | backend/migrate, Compose | Defaults `info` and `app-production`. |

#### Standalone mode

```sh
cp .env.production.example .env.production
# replace POSTGRES_PASSWORD and set SITE_ADDRESS, APP_ORIGIN, and optional SMTP
docker compose --env-file .env.production -f compose.production.yaml -f compose.production.standalone.yaml up -d --build
```

The `migrate` service runs `app-backend migrate` to completion before the backend starts; backend startup migration remains idempotent. Caddy publishes host ports 80/443, redirects HTTP to HTTPS, obtains a public ACME certificate for a public `SITE_ADDRESS` or an internal-CA certificate for `localhost`, serves the SPA and deep links, proxies `/api/*`, and sets HSTS on HTTPS responses. The backend runs as uid 10001 on the internal network; PostgreSQL has no host port. Reset data with `docker compose --env-file .env.production -f compose.production.yaml -f compose.production.standalone.yaml down -v` after copying the same files used to start the stack.

#### External-proxy mode

Omit `compose.production.standalone.yaml`. Set `SITE_ADDRESS=http://:8080`; the web image serves HTTP-only on internal port 8080 with no host port, no ACME, no TLS redirect, and no HSTS. The platform proxy terminates TLS, owns HSTS, and routes the domain to the web container's internal port (8080). Keep `APP_ORIGIN` at the public HTTPS origin and `COOKIE_SECURE=true`. If the backend image runs as a separate resource, set `API_UPSTREAM` to its internal address; alternatively route `/api` on the platform proxy directly to the backend, though pointing `API_UPSTREAM` at it keeps one origin and the same security header behavior. Set `WEB_TRUSTED_PROXIES` to the platform proxy network CIDR and include that CIDR in `TRUSTED_PROXIES` alongside the Compose app subnet; otherwise Caddy ignores incoming forwarding headers or the backend keys throttling on the proxy address instead of the client.

#### Security header ownership

- Backend responses always carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` from the shared router security middleware; the backend never sets HSTS.
- Caddy sets `Strict-Transport-Security: max-age=31536000; includeSubDomains` on HTTPS responses, including proxied API responses, and does not set it in HTTP-only external-proxy mode.
- SPA responses (the built `index.html` and assets, including deep-link fallbacks) carry `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`, plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY`. `style-src 'unsafe-inline'` matches the production build's shadcn Chart (Recharts) inline styles and injected chart style element; scripts and connections stay same-origin.
- Caddy does not add or override the CSP on `/api/*`; backend JSON responses keep their own CSP header. `/metrics` and `/metrics/*` return `404` from Caddy even if an internal metrics listener is enabled in the backend.

#### Coolify and external TLS proxies

Coolify terminates TLS with its own proxy (Traefik) and routes a domain to a component's internal port; it does not need Compose `ports:` for domain routing. Two paths work:

1. **Docker Image resources (Coolify PostgreSQL or external database):**
   - Build and push the images, or use the repository Dockerfiles; keep the published names `ghcr.io/<owner>/<repo>-backend:<tag>` and `ghcr.io/<owner>/<repo>-web:<tag>`. Configure GHCR registry credentials in Coolify when the packages are private.
   - Create the PostgreSQL resource on Coolify (or use another managed database) and note its internal connection URL. The migration step is a one-shot `app-backend migrate` run with that `DATABASE_URL` before starting the backend (Coolify pre-deployment command or one-off command); backend startup migration remains idempotent.
   - Add the backend resource from the backend image: internal port `3000`, no host port, env `BIND_ADDR=0.0.0.0:3000`, `DATABASE_URL`, `APP_ORIGIN=https://<domain>`, `COOKIE_SECURE=true`, `TRUSTED_PROXIES`, optional SMTP, and optional internal `METRICS_BIND_ADDR`. `TRUSTED_PROXIES` includes the Coolify proxy network CIDR (and the Compose app subnet when Compose is used).
   - Add the web resource from the web image: internal port `8080`, env `SITE_ADDRESS=http://:8080`, `API_UPSTREAM=http://<backend-internal-address>:3000`, and `WEB_TRUSTED_PROXIES=<coolify proxy network CIDR>`. Always set `API_UPSTREAM` to the backend's internal Coolify address (the image default `http://backend:3000` is Compose-only); set the Coolify domain to route to port `8080`. If routing `/api` on the Coolify proxy directly to the backend instead, still set `API_UPSTREAM` so misrouted requests do not hit an unresolved name; the web proxy path is recommended so SPA and API share the same request path.
   - Find the proxy network subnet with `docker network inspect coolify --format '{{range .IPAM.Config}}{{.Subnet}} {{end}}'` (Coolify's own network is normally `coolify`); use that CIDR for `WEB_TRUSTED_PROXIES` and add it to `TRUSTED_PROXIES`. If the platform proxy reaches the backend directly, the backend trusts the platform proxy peer; if traffic goes through Caddy, the backend trusts the Caddy peer on the Compose subnet and skips the platform proxy entry in `X-Forwarded-For`.
2. **Compose resource (Compose PostgreSQL service):**
   - Deploy `compose.production.yaml` only (no standalone override), with env `SITE_ADDRESS=http://:8080`, `APP_ORIGIN=https://<domain>`, `COOKIE_SECURE=true`, PostgreSQL credentials, `WEB_TRUSTED_PROXIES=<coolify proxy network CIDR>`, and `TRUSTED_PROXIES=<compose subnet>,<coolify proxy network CIDR>`. No host port is published; the migrate service runs before the backend.
   - Enable Coolify's "Connect To Predefined Network" (or attach the web container to the Coolify proxy network) so the proxy can reach the web container on port `8080`; set the domain and container port `8080`.
   - After deployment verify `https://<domain>/api/health` and `/api/ready` return `200`, `/` and deep links serve the SPA, `/metrics` returns `404`, and responses carry the expected HSTS/CSP headers. The platform proxy owns HSTS in this mode; Caddy still emits the SPA CSP and other headers.

#### Production smoke

```sh
bun run production
```

`bun run production` (entry point `scripts/production.ts`, modules under `scripts/production/setup/`, `docker/`, `checks/`, and `modes/`) is the one-command integration proof for the production artifacts. It requires Docker with Compose and Playwright Chromium (`bunx playwright install chromium`). It builds the production images from current source (honoring `BACKEND_IMAGE` and `WEB_IMAGE` when set), inspects existing Docker networks and chooses unused private `/24` subnets for the Compose network and the simulated external proxy network, allocates free host ports and refuses ports in use or conflicting Compose project resources, renders temporary env files with generated throwaway PostgreSQL passwords in a temporary directory (never `.env.production` or the working tree), and runs both modes under isolated Compose projects. In CI, `.github/workflows/production.yml` passes `BACKEND_IMAGE` and `WEB_IMAGE` as the GHCR repository names tagged with the commit SHA, runs the smoke, and pushes those same images after the smoke passes (see [Production workflow](#production-workflow)).

Standalone TLS mode is started with both Compose files and checks HTTPS with the internal certificate (verification ignored only for this local run), HTTP-to-HTTPS redirect (Location preserves path/query and omits the mapped port), HSTS and SPA security headers/CSP on the app, an asset, and deep-link fallbacks, backend CSP/headers on `/api/health`, `/api/ready`, and an unknown `/api` path's JSON error envelope, `/metrics` and `/metrics/foo` returning `404`, backend uid non-zero, applied migrations against `backend/migrations/`, no host-published PostgreSQL or backend ports, and a headless Chromium load over HTTPS of the Vietnamese setup screen with zero console/CSP errors (only the expected pre-login `/api/auth/me` 401 resource console entry is ignored) plus a `/notes` deep link navigation and reload of the resulting SPA route. External-proxy mode reuses the same image tags and base Compose file with `SITE_ADDRESS=http://:8080`, a simulated external proxy network trusted by `WEB_TRUSTED_PROXIES` and `TRUSTED_PROXIES`, and helper peers on that network; it checks HTTP-only serving without HSTS or TLS redirect, SPA/API/headers/deep links, `/metrics` `404`, no host-published ports, an untrusted direct peer can reach the SPA, and trusted forwarded clients receive independent throttle buckets while an untrusted peer's forged `X-Forwarded-For` is ignored. Cleanup removes helper containers, Compose containers/volumes/networks, the temporary network and env directory, and browser processes on success or failure, verifies no project or smoke-labeled resources remain, and waits for standalone host ports to be released. Failures name the failing step/check and expected/actual or command output. Pure logic and orchestration tests live beside the modules under `scripts/production/` and run with `bun run test` without Docker.

#### Production workflow

`.github/workflows/production.yml` runs on pull requests, pushes to `main`, and semantic-version tag pushes (`v*.*.*`). It cancels superseded runs, declares `contents: read` by default and `packages: write` for the job, sets up Bun and Playwright Chromium, installs root dependencies, computes lowercase GHCR repository names from the owner and repository (`ghcr.io/<lowercase owner>/<lowercase repo>-backend` and `-web`), and runs `bun run production` with `BACKEND_IMAGE` and `WEB_IMAGE` tagged with the commit SHA. The images the smoke exercises are therefore exactly the images available for publishing.

On pushes to `main` and `v*.*.*` tags only (`github.event_name == 'push'` and a `main` or `v*` ref), after the smoke passes, the workflow logs in to `ghcr.io` with `GITHUB_TOKEN` and pushes both images without rebuilding: the commit SHA tag plus `main` on main pushes or the lowercase release tag (for example `v0.1.2`) on tag pushes. Pull request runs never log in or push; fork pull requests only run the build and smoke. Failures name the failing step, and an `always()` cleanup step removes leftover smoke-labeled containers and networks and `production-smoke-` Compose projects without touching other runner resources.

First-time repository settings outside the repository: the workflow requests `packages: write`, so repository and organization Actions policies must allow the workflow token to publish packages. The first successful `main` or tag push creates or updates the `-backend` and `-web` GHCR packages; set each package's visibility (public or private) and link it to the repository in GitHub package settings, and configure GHCR credentials in Coolify or another deployment platform when packages are private. Branch protection can require the `Production CI` workflow check after its first run.

### Dependencies

- **Vulnerability scan:** `.github/workflows/dependency-audit.yml` audits both ecosystems on dependency or workflow changes and weekly (`17 4 * * 1`), with manual `workflow_dispatch`: the `audit` job runs `cargo audit --file backend/Cargo.lock` when `backend/Cargo.toml`, `backend/Cargo.lock`, `.cargo/audit.toml`, or the workflow changes, and the `bun-audit` job installs with frozen lockfiles and runs `bun audit` for the root and frontend lockfiles when `package.json`, `bun.lock`, `frontend/package.json`, `frontend/bun.lock`, or the workflow changes. Any advisory fails its job. `.cargo/audit.toml` denies all findings by default, including warnings. Record an exception only by adding its RUSTSEC ID to `ignore` with a comment explaining why it is acceptable, what it affects, and when to revisit it; the current `chrono` unmaintained exception is limited to internal timestamp formatting and mapping.
- **Automated updates:** `renovate.json` restricts Renovate to Cargo (`backend/Cargo.toml`), Bun (root and `frontend/` manifests with their committed `bun.lock` files), and GitHub Actions. Update commits use the repository's commitlint icon-header format so the Commitlint workflow accepts them.
- **Manual repository setup:** install the Mend Renovate GitHub App on the repository. For vulnerability fix pull requests, enable Dependency Graph and Dependabot alerts in repository security settings and grant the app read access to Dependabot alerts. Downstream products inherit `renovate.json` and `.cargo/audit.toml`; each repository enables the app and alerts once.

### Monitoring

- **Internal Prometheus listener:** `METRICS_BIND_ADDR` is disabled when unset or empty. When set, the backend validates and binds it before serving, serves only `GET /metrics` with Prometheus text exposition and no session authentication, shuts it down with the main server, and fails startup on invalid configuration or bind failure. Keep it on loopback or an internal network and never proxy `/metrics` from the public origin.
- **Instance and label safety:** each application instance owns its registry rather than using process-global state. HTTP telemetry uses matched route templates and fixed labels, excludes health, readiness, metrics, and monitoring traffic, and never places raw path parameters, query strings, PII, or Note content in labels. Feature-level expectations live in [FEATURES.md](FEATURES.md).
- **Process and database pool telemetry:** Prometheus and the overview expose `process_cpu_usage_ratio`, `process_resident_memory_bytes`, `process_threads`, `process_open_fds`, and `database_pool_connections{state="size|idle|active|max"}`. Process telemetry is collected on Linux; when a field or platform is unsupported, its Prometheus series is omitted and its overview field is `null` instead of failing startup or requests. Pool values are read from the live SQLx pool on each scrape or overview request.
- **Database operation telemetry:** a shared timing helper wraps feature-boundary database calls for template operations in auth, password reset requests and token consumption, email verification token issuance and consumption, signed-in password change updates, setup, RBAC, and housekeeping cleanup (expired sessions, expired reset tokens, and unverified Users past 24 hours under `unverified_users_cleanup`) plus product operations registered by the product module, including Notes list/create/delete. `TemplateDatabaseOperation` and `ProductDatabaseOperation` combine into one compile-time `DatabaseOperation` catalogue whose unique labels are known at startup; it records `database_operation_duration_seconds{operation}` histograms and `database_operation_errors_total{operation}` counters. Labels never include user identifiers, emails, passwords, tokens, reset or verification links, SQL text, query strings, Note content, or free-form error messages. The same telemetry appears under `database.operations` in the overview response shape; screen behaviour lives in [FEATURES.md](FEATURES.md).
- **Bounded history and windows:** a background sampler records one point every 5 seconds into a bounded ring buffer of 720 points (one hour), starts with the server, and stops with graceful shutdown; sampling interval, capacity, and clock are injectable for deterministic tests. `GET /api/monitoring/overview` accepts `window=5m|15m|1h` (default `5m`; invalid values return `422 validation_error` with `field: "window"`) and returns matching `series` and `window_kpis` without unbounded memory growth.
- **Auth event telemetry:** `auth_events_total{event="..."}` counts fixed events `sign_in_success`, `sign_in_failure`, `sign_in_lockout`, `rate_limited`, `registration`, `setup_completed`, and `csrf_rejected` at the auth, setup, and CSRF boundaries. Labels never include emails, user identifiers, passwords, tokens, cookies, session identifiers, or request content; the same fixed counters appear in the overview response under `auth`.
- **Background task telemetry:** the session cleanup loop removes expired sessions, expired password reset tokens, and unverified Users whose `created_at` is at least 24 hours in the past (database time), records one complete cycle at a time, records the User deletion under `unverified_users_cleanup`, continues after failures, and updates `background_task_last_success_timestamp_seconds`, `background_task_duration_seconds`, `background_task_consecutive_failures`, and `background_task_status{status="pending|healthy|error"}` for `task="session_cleanup"`. Before the first cycle the overview reports `pending` with null last-success and duration; a successful cycle updates the timestamp and duration and resets consecutive failures, while failures set `error` and increment consecutive failures without advancing last success.
- **Computed alerts:** `GET /api/monitoring/overview` evaluates alerts at collection time from the live snapshot, live pool and process samples, database readiness, and background task status, returning them ordered critical before warning as `alerts: [{code, severity, task}]` (`task` is the fixed task name for background alerts and `null` otherwise). Critical alerts: `database_unavailable` when the readiness query fails; `background_task_failed` when a background task status is `error`; `background_task_stale` when a healthy task's last success is older than 2 hours. Warning alerts: `high_5xx_rate` when the live 5xx rate exceeds 5% (`> 0.05`); `high_latency_p95` when the live p95 exceeds 1 second; `high_database_pool_utilization` when active/max pool connections reach 80% (`>= 0.8`); `high_process_cpu` when process CPU reaches 80% (`>= 0.8`). Thresholds are monitoring-module constants, not deployment configuration. HTTP warnings use the live since-startup snapshot, so a transient spike clears after subsequent traffic dilutes the ratio or percentile (or after a restart), while windowed KPIs and charts show the selected trail period. Alerts contain fixed codes, severities, and task names only—no PII, user identifiers, free-form errors, or Note content.
- **Authenticated overview and screen:** `GET /api/monitoring/overview` requires `monitoring:read` in an admin-scoped session, independently of `roles:manage`, and returns the `Overview` contract with `Cache-Control: no-store`; computed alerts and refresh behavior are described above. The SPA exposes "Giám sát" only at `/admin/monitoring` for `monitoring:read` Users inside `/admin`, loads the screen lazily, renders a green/warning/critical alert panel, shadcn Chart (Recharts) history charts for traffic, latency percentiles, CPU, memory, and pool usage, a database operations table, auth outcome cards, and background task status cards, and provides a 5m/15m/1h selector; screen states and polling behavior live in [FEATURES.md](FEATURES.md).

### First-run setup

#### Prerequisites

| Requirement | Value |
| --- | --- |
| PostgreSQL | Reachable through `DATABASE_URL` |
| Frontend origin | Public origin in `APP_ORIGIN` |
| Production TLS | `COOKIE_SECURE=true`, TLS terminated at the reverse proxy |

#### Onboarding flow

1. Start the backend and frontend.
2. Open the frontend at `/`; while setup is pending it redirects to `/setup`.
3. Enter the first admin's email, password, and password confirmation on the Vietnamese onboarding screen.
4. Success creates the first admin User with the built-in `admin` role, records `instance_setup.owner_user_id`, marks setup complete, and signs the admin into Notes at `/notes`.
5. Open `/admin` and sign in again there for the admin area; the setup session is not admin-scoped.

#### Behavior reference

Setup is stored in the singleton `instance_setup` row; `completed_at is null` is the sole source of truth for whether onboarding is required. `/api/setup/admin` hashes the password before locking the setup row `FOR UPDATE`, creates the admin User with the built-in `admin` role, and sets `completed_at` and `owner_user_id` atomically.

| Situation | Result |
| --- | --- |
| Fresh database | Frontend fetches setup status before session loading and renders the onboarding screen at `/setup`; `/` redirects there while setup is pending; setup status reports `required: true` |
| Admin area after setup | `/admin` requires a fresh sign-in at `/admin` before showing admin-scoped screens; the Notes session alone cannot call admin APIs |
| Replayed request after completion | `409 setup_completed` |
| Setup complete | Status reports `required: false`; `/setup` redirects to `/login` or `/notes` and the onboarding screen is never shown again |
| Normal registration before setup completes | Still works and assigns only `member`; onboarding never promotes an existing email |
| Setup complete, then every admin removed | Setup stays permanently closed |

#### Reset a deployment

There is no API reset.

- **Fresh development deployment with no data:**
  ```sh
  docker compose down -v
  docker compose up -d
  ```
- **Fresh production deployment with no data:** stop the production stack with the same `compose.production.yaml` (and standalone override, when used) plus `down -v`, then start it again; use `.env.production`.
- **Deployment with existing data:** use the [Operator CLI](#operator-cli) or database access instead of reopening setup.

### Operator CLI

Run operator commands without starting the HTTP server:

```sh
cd backend
cargo run -- migrate
cargo run -- admin grant user@example.com
```

Run the built binary directly as `app-backend migrate` or `app-backend admin grant <email>` with `DATABASE_URL` set in the environment or `backend/.env`. Both commands exit `0` on success or non-zero with a message naming the problem, and usage output lists both commands.

#### Database migration

`app-backend migrate` connects to `DATABASE_URL`, applies the same migrations as server startup (application migrations and the `tower_sessions.session` store migration), closes the pool, and exits `0` without binding an HTTP listener or starting background tasks. A fresh database is migrated in one run, and re-running against an already migrated database is idempotent. Missing, blank, invalid, or unreachable `DATABASE_URL` exits non-zero with a clear message naming the problem. Use `migrate` for a controlled one-shot deployment step before backend processes start; startup migration remains in place and idempotent.

| Situation | Behavior |
| --- | --- |
| Fresh database | Applies every pending application migration and creates `tower_sessions.session`, then exits `0` |
| Already migrated database | Applies nothing and exits `0` |
| Missing, blank, or invalid `DATABASE_URL` | Exits non-zero naming `DATABASE_URL` |
| Unreachable database | Exits non-zero reporting the connection failure without leaking credentials |
| HTTP listener and background tasks | Not started or bound |

#### Admin recovery

Grant the built-in `admin` role to an existing User without creating an account or handling a password:

```sh
cd backend
cargo run -- admin grant user@example.com
```

The command shares the `instance_setup` row lock with onboarding.

| Situation | Behavior |
| --- | --- |
| Missing argument, invalid email, or unknown User | Exits non-zero without creating a User or password |
| Valid email | Normalizes email, displays User ID, email, creation time, and waits for `y`/`yes` confirmation |
| Declined confirmation | Aborts with no changes |
| Confirmed grant | One transaction under the `instance_setup` row lock: grants `admin` idempotently; when setup is pending, sets `completed_at` and `owner_user_id` to that User |
| Race with onboarding | Only one side wins; the other aborts with no changes |
| Exit | Returns `0` or non-zero with a message; passwords are never logged |

### Protected ownership transfer

There is no API endpoint for transferring ownership. An operator with database access grants the new owner `admin` if needed, then updates the singleton owner under the same row lock:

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

> **Before committing:** verify the new owner's email exists and has `roles:manage`. The old owner keeps existing role assignments unless the operator changes them separately.

### Production checklist

- [ ] Build or pull pinned images with `BACKEND_IMAGE` and `WEB_IMAGE`; keep real secrets only in the gitignored `.env.production` or platform secret store, never in the image or repository.
- [ ] Verify the `Production CI` workflow passed on the commit or tag being deployed and the expected GHCR tags exist (`ghcr.io/<owner>/<repo>-backend` and `-web` with the commit SHA plus `main` or the release tag); configure GHCR package visibility, repository linking, and registry credentials for private packages.
- [ ] Run `app-backend migrate` before starting backend processes, or use the one-shot Compose `migrate` service; backend startup migration remains idempotent.
- [ ] Terminate TLS before public exposure: use standalone Caddy (`SITE_ADDRESS=<hostname>` plus `compose.production.standalone.yaml`) or an external proxy routing the domain to web port 8080 with `SITE_ADDRESS=http://:8080`.
- [ ] Keep `COOKIE_SECURE=true` and set `APP_ORIGIN` to the public HTTPS origin.
- [ ] Set `TRUSTED_PROXIES` to the reverse proxy addresses or CIDR ranges: the Compose app subnet for standalone; the Compose app subnet plus the platform proxy network CIDR for an external proxy. Set `WEB_TRUSTED_PROXIES` to the platform proxy network CIDR in external-proxy mode and leave it loopback-only in standalone mode.
- [ ] Keep PostgreSQL and the backend without host ports; publish host ports only through `compose.production.standalone.yaml`.
- [ ] Keep `METRICS_BIND_ADDR` on an internal listener or unset; never expose `/metrics` through Caddy or a platform route.
- [ ] Use a URL-safe PostgreSQL password or percent-encoded `DATABASE_URL`; back up the PostgreSQL and Caddy volumes.

## 7. Security Considerations

| Field | Value |
| --- | --- |
| Authentication | Local email/password; Argon2id hashing; opaque server-side sessions in PostgreSQL; `HttpOnly` cookie; session rotation on registration and sign-in; 7-day idle and 30-day absolute expiry |
| Authorization | Flat Core RBAC with built-in `admin`/`member` roles and custom roles; `notes:*` permissions gate Note verbs; `roles:manage` gates admin endpoints; `monitoring:read` gates the monitoring overview and computed alerts independently of `roles:manage`; owner-scoped Note queries; protected-owner and last-admin guards |
| Data Encryption | TLS in transit, terminated at the reverse proxy in production; Argon2id password hashing and SHA-256 reset and verification token hashing at rest; no application-level database encryption is configured |
| Key Security Practices | Same-origin CSRF checks with `X-CSRF: 1`; no cross-origin CORS; baseline security response headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`) on every backend response, with HSTS left to the TLS-terminating reverse proxy; per-IP throttling keyed on the TCP peer address or a client IP resolved only through configured trusted proxies, and per-User lockout; generic sign-in, forgot-password, resend-verification, and invalid verification-link responses; signed-in change requires the current password and counts failures toward the persisted lockout; reset and verification tokens stored only as SHA-256 hashes and delivered in URL fragments; database triggers and row-lock guards; secret-free structured logs; monitoring alerts and database-operation labels expose only fixed codes, severity, task labels, and operation names with no PII, passwords, tokens, cookies, session identifiers, or Note content; no internal details in error responses |

### Authentication scope

- Local email/password only. MFA, passkeys, OIDC, and social login are out of MVP scope.
- Email verification records a verified state in `users.email_verified_at` and exposes `email_verified` in auth payloads. Registration creates an unverified User, signs them in, and, when SMTP is configured, emails a Vietnamese 24-hour single-use `/verify-email#token=...` link stored only as a SHA-256 hash; setup creates the first admin verified and the migration backfills existing Users as verified. `POST /api/auth/verify-email` consumes the token atomically, sets the verified state, and works with or without a session; `/verify-email` confirms the link in the browser whether signed out or signed in. The template-owned signed-in layout shows an unverified notice above product routes and the signed-in `/change-password` route while `email_verified` is false, and `POST /api/auth/resend-verification` returns a uniform `204` with a 60-second cooldown and `503` when SMTP is unset. The housekeeping cycle deletes Users still unverified 24 hours after `created_at` (database time) along with their roles, notes, throttle rows, and tokens; verified Users are never deleted, a deleted User's session is rejected on its next request through the normal User lookup, and the email can register again as a fresh unverified User.
- Password reset is available through optional SMTP with Vietnamese `/forgot-password` and `/reset-password` screens, hashed single-use token storage, resend cooldown, expiry cleanup, and generic responses. Signed-in password change is available at `/change-password` and `POST /api/auth/password/change`, keeps the current session (including admin scope) while revoking every other session, counts wrong current-password attempts toward the persisted lockout, and clears reset tokens on success.
- Available: first-run onboarding, operator `migrate` and `admin grant` CLI, and a separate `/admin` portal with fresh admin sign-in, role management, User role assignment, and monitoring through the API and Vietnamese admin screens, with protected-owner and last-admin guards enforced on the server.

### Sessions

| Property | Value |
| --- | --- |
| Storage | Opaque server-side session in PostgreSQL (`tower_sessions.session`) |
| Cookie | `HttpOnly`, `SameSite=Lax`, `Path=/`, no `Domain` |
| `Secure` | Enabled by default; disabled with `COOKIE_SECURE=false` for local HTTP |
| Idle timeout | 7 days, extended by activity |
| Absolute timeout | 30 days |
| Rotation | Registration and sign-in rotate the session identifier |
| Password version | Registration, sign-in, setup, and admin sign-in store the User's `password_version` in the session; each authenticated request compares it with the User's current version; successful password change increments the User's version and updates only the current session's stored version so it stays signed in with its admin scope |
| Revocation | On version mismatch the session-lifetime middleware logs the session out, clears the admin scope and session cookie state, and treats the request as unauthenticated so it and following requests return `401 unauthorized`; admin endpoints reject stale sessions, and every other session for the User is revoked on its next request after reset or change |
| Cleanup | Background task deletes expired sessions, expired password reset tokens, and unverified Users whose `created_at` is at least 24 hours in the past (database time) with cascading roles, notes, throttle rows, and tokens while the server runs; verified Users are never deleted |
| Cookie contents | No User data; the browser never receives an API token |

### Request security

- Router-level middleware adds `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` to every backend response: success responses, validation and auth errors, the shared error envelope, unknown-route `404` and unsupported-method `405` fallbacks, health/readiness, CSRF rejections, authenticated routes, and the internal metrics listener. Headers are not duplicated, a value already set by a handler is not overwritten, and status codes and bodies are unchanged.
- The backend does not set `Strict-Transport-Security`; HSTS is the responsibility of the TLS-terminating reverse proxy. Caddy emits HSTS on HTTPS responses in standalone mode; in HTTP-only external-proxy mode the platform TLS proxy owns HSTS.
- The production web image sets `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and `X-Frame-Options: DENY` on SPA and static responses, falls back to `index.html`, proxies only `/api/*`, returns `404` for `/metrics`, and preserves the backend's own CSP header on proxied API responses (see [Production deployment](#production-deployment)).
- Unsafe `/api` methods pass through CSRF middleware before handlers: same-origin `Origin` (or fallback `Referer`), reject cross-site `Sec-Fetch-Site`, and require `X-CSRF: 1`.
- No cross-origin CORS is enabled; frontend and API share one origin in production.
- Every Note query is scoped to the signed-in User; another User's Note is reported as `404`. Permissions gate the verb and never bypass ownership.

### Password and login

- Argon2id password hashing.
- Passwords are 15-128 characters with a common-password blocklist and no composition or rotation rules.
- Sign-in failures are generic (a dummy Argon2id verification equalizes unknown emails), returning `401 invalid_credentials` for unknown email or wrong password.
- Forgot-password generates at least 32 cryptographically secure random bytes encoded URL-safe, stores only its SHA-256 hash with one row per User, and returns the same `204` confirmation whether or not a User exists. The reset link puts the token in the URL fragment (`/reset-password#token=...`); the default token lifetime is 1800 seconds and resend cooldown is 60 seconds. Email content is Vietnamese plain text with the link and expiry; delivery runs asynchronously after storing and failure logs omit the email address, token, link, and SMTP credentials. A locked-out User can still request a reset email.
- Reset validates the new password with the same 15–128 character and common-password policy before consuming the token, hashes it with Argon2id off the async thread, and atomically consumes only an unexpired token by its stored hash so concurrent requests using one token yield one success and one `400 invalid_reset_token`. On success it updates the User, increments `password_version` in the same transaction so every pre-existing Notes and admin-scoped session is invalidated on its next request, deletes all reset tokens for that User, clears the persisted sign-in lockout, and returns `204` without creating a session. Sessions created after the reset with the new password store the incremented version and work normally.
- Signed-in change requires a session, CSRF, and the per-IP auth throttle. It validates the new password with the same policy (`422 validation_error`, `field: "new_password"`), checks the persisted lockout (`429 rate_limited` while locked), verifies the current password with Argon2id off the async thread, and records a wrong current password as a persisted failure (`400 invalid_current_password`, `field: "current_password"`) without changing the password, version, session, or reset tokens. On success it hashes the new password with Argon2id off the async thread, updates the hash, increments `password_version`, updates only the current session's stored version so it stays signed in with its admin scope, clears the persisted lockout, and deletes all reset tokens for the User in one transaction, returning `204`. Every other session for the User is invalidated on its next request through the version middleware, and the old password stops working while the new password works.
- Email verification generates 32 cryptographically secure random bytes encoded URL-safe, stores only its SHA-256 hash with one row per User and a default lifetime of 86400 seconds, and sends a Vietnamese plain-text link `{APP_ORIGIN}/verify-email#token=...` stating its 24-hour validity. Delivery runs asynchronously after storing on registration; SMTP unset logs the skipped delivery and still returns `201`, and delivery failure logs an error without the email address, token, or link while keeping the account and token. `POST /api/auth/verify-email` validates a well-formed base64url token (`422 validation_error`, `field: "token"` when missing or malformed), then atomically deletes the unexpired token by hash and sets `email_verified_at` in one transaction so replaying a link yields `400 invalid_verification_token`; expired, used, and unknown tokens return the same error without changing any User. The endpoint requires no session, sits under the per-IP auth throttle, and leaves an existing session usable. `POST /api/auth/resend-verification` validates and normalizes the email, returns `503` before any lookup when SMTP is unset, returns the same empty `204` for unknown emails, verified Users, and unverified Users inside the 60-second cooldown, and otherwise replaces the User's single token row with a new 24-hour hash and sends the email asynchronously under the same per-IP throttle and logging rules. Setup creates the first admin verified; the admin role grant CLI leaves verification untouched.

### Throttling and lockout

| Control | Default | Behavior |
| --- | --- | --- |
| Per-IP throttle | 10 requests / 60 seconds | Covers all `/api/auth/*` and `/api/setup/*`; over the limit returns `429 rate_limited` |
| Per-User lockout | 5 failures / 15 minutes | Persisted in PostgreSQL (`login_throttle`); failed sign-ins and wrong current-password attempts count toward the same counter; while locked, even the correct password returns `429 rate_limited` and password change returns `429 rate_limited`; another User is unaffected; successful sign-in, reset, or change clears failures |

**Per-IP throttle limits:**

- Process-local fixed-window limiter for a single instance; resets when the process restarts.
- Keyed on the resolved client IP. The TCP peer address remains the source of truth: when the peer is not in `TRUSTED_PROXIES` (or the setting is empty), `X-Forwarded-For` is ignored entirely. When the peer is trusted, `X-Forwarded-For` is parsed right-to-left skipping trusted addresses and the first untrusted address is the client; if every entry is trusted the leftmost entry is used, and a missing, empty, or malformed header falls back to the peer address. A direct client cannot spoof its address with forwarding headers.
- Horizontal scaling needs a shared per-IP store.

### Roles and permissions

Authorization uses flat Core RBAC in PostgreSQL (`roles`, `permissions`, `role_permissions`, `user_roles`)—no role hierarchy, constraints, wildcard permissions, or external policy engine. Template permissions (`roles:manage`, `monitoring:read`) and product permissions (`notes:*`) are defined separately and combined into one closed catalogue:

| Permission | Owner | Purpose | Guarded route |
| --- | --- | --- | --- |
| `roles:manage` | Template | RBAC administration | `/api/permissions`, `/api/roles`, `/api/users` |
| `monitoring:read` | Template | Read live performance overview and computed alerts | `GET /api/monitoring/overview` |
| `notes:create` | Product | Create a Note | `POST /api/notes` |
| `notes:read` | Product | List own Notes | `GET /api/notes` |
| `notes:update` | Product | Future Note editing; seeded but unused | None |
| `notes:delete` | Product | Delete own Note | `DELETE /api/notes/{id}` |

The built-in `admin` role holds all six permissions and the built-in `member` role holds the four `notes:*` permissions. Database triggers keep both built-in roles immutable and undeletable and prevent removing or changing their permission grants; future migrations can grant any permission to `admin` and ordinary permissions to `member`, except `roles:manage` and `monitoring:read`, which the database rejects for `member`. New Users receive `member` in the same transaction as registration, and the RBAC migration backfills existing Users into `member`.

`roles:manage` is a normal permission grantable to custom roles and `admin`; `monitoring:read` is independent of `roles:manage`, so holding one never grants the other, and monitoring alerts remain restricted to `monitoring:read` holders. Built-in roles stay immutable in both the API and database, and assigned roles cannot be deleted. User search matches normalized email substrings and returns current role IDs plus owner status. Role and User-role mutations run under the singleton `instance_setup` row lock: changes that would leave no User with `roles:manage` return `409 last_admin_required`, deleting an assigned role returns `409 role_in_use`, and removing the protected owner's `roles:manage` capability or deleting the owner returns `409 protected_owner`; concurrent changes cannot remove the final capability. Role and permission changes, User role changes, and rejected guard events are logged without secrets.

The protected owner is recorded in `instance_setup.owner_user_id` during onboarding or CLI recovery. The management API rejects replacing the owner's role assignments if the result would drop every role granting `roles:manage` (whether the built-in `admin` role or a custom role grants it), rejects editing a custom role if that edit would strip the owner's final `roles:manage` capability, and rejects `DELETE /api/users/{id}` for the owner; all of these return `409 protected_owner` and leave assignments unchanged. `instance_setup.owner_user_id` uses `ON DELETE RESTRICT` so PostgreSQL also rejects deleting the owner directly. User deletion is not supported through the API.

The closed permission catalogue is mirrored by `rbac::Permission`, which combines `TemplatePermission` with the product module's `ProductPermission`; uniqueness and equality with the seeded rows are checked by tests. In the frontend, `defineProductModule` validates and freezes the product's routes (absolute static paths with required non-empty navigation labels), home path, name, page title, logo, auth copy, and permission labels; the shared app sets the document title and favicon from that branding, renders product screens inside the product context and the shared signed-in layout, and combines template-owned admin permission labels with product labels while falling back to each permission's description when unlabeled. Template code mounts product routes through the single `product::routes()` composition point so they inherit the shared session, CSRF, error envelope, and telemetry layers. A permission-aware extractor runs a live `EXISTS` query before body or path validation, after CSRF and authentication checks; admin endpoints use a second extractor that also requires the admin session scope stored by `POST /api/admin/session`. Normal Notes sign-in never sets that scope, so an admin signed in only at `/login` gets `401 unauthorized` from admin APIs until signing in at `/admin`; permission checks still run first, so a non-admin gets `403 forbidden`. There is no permission cache, so revoking a permission or role assignment takes effect on the next request. `GET /api/auth/me` includes the signed-in User's sorted effective permission codes.

## 8. Development & Testing Environment

| Field | Value |
| --- | --- |
| Local Setup Instructions | From the repository root run `bun run setup` then `bun run dev` (see [README.md quick start](../README.md#-quick-start)). `setup` checks the pinned Bun, Rust toolchain (`clippy`/`rustfmt`, minimum 1.94), and Docker Compose, installs root and frontend dependencies, creates `backend/.env` only when missing, starts PostgreSQL and Mailpit with health waits, and reports optional `sqlx-cli`, Playwright Chromium, and `cargo-watch`; `dev` starts Compose, backend (`cargo watch -x run` when available, otherwise `cargo run`), and Vite, waits for `/api/health`, prefixes logs, stops app processes on exit, and leaves Compose running; after `setup`, `bun run init [--name <name>] [--route <path>] [--label <label>]` turns the checkout into a clean starter product on a clean worktree with a reachable database and `sqlx-cli` |
| Testing Frameworks | Cargo integration tests against real PostgreSQL (isolated database per test), frontend Bun unit tests colocated beside pure-logic modules (`bun run test` from `frontend/`), root Bun harness and tooling tests (`bun run test`), Playwright browser acceptance at 390px and 1440px |
| Code Quality Tools | `rustfmt`, Clippy with warnings denied, Oxlint, `tsc -b` typecheck + Vite production build, Lefthook, Commitlint |

### SQLx offline cache

SQLx queries are compile-time checked and the offline cache lives in `backend/.sqlx/`. Local development sets `SQLX_OFFLINE=false` in `backend/.env.example`, so checked queries compile against the live development database and editing a checked query does not require regenerating the cache first; an existing `backend/.env` is not overwritten by `bun run setup`, so set it to `false` there as well. CI workflows, browser acceptance, and sample-product builds set `SQLX_OFFLINE=true` and build from the committed cache, which must match the checked queries; sample-product cache regeneration explicitly sets it to `false` against its throwaway migrated database, and a clean build with `SQLX_OFFLINE=true` works without a live database.

Cache regeneration and verification require `sqlx-cli` 0.9.1 (see [README requirements](../README.md#requirements)) and a reachable database. From the repository root, with PostgreSQL running and `backend/.env` present or `DATABASE_URL` set in the environment:

```sh
bun run db:migrate
bun run db:prepare
bun run db:check
```

`bun run db:migrate` runs `cargo sqlx migrate run` from `backend/`; `bun run db:prepare` runs migrate then `cargo sqlx prepare -- --all-features` to regenerate `backend/.sqlx/`; `bun run db:check` runs `cargo sqlx prepare --check -- --all-features` to verify the committed cache matches checked queries. `bun run check` runs the same prepare check as part of its full local checks. The commands read `DATABASE_URL` from the process environment or `backend/.env`, run against the live database, and fail with actionable output when `sqlx-cli` is missing, `DATABASE_URL` is missing or invalid, or PostgreSQL is unavailable. `bun run init` applies the new removal and permission migrations, regenerates `backend/.sqlx/` with `SQLX_OFFLINE=false` against the migrated database, and verifies a clean `SQLX_OFFLINE=true` build. After changing schema or checked SQL, including after a Template update or Notes removal, regenerate the cache with `bun run db:prepare` instead of editing or hand-merging generated files, and commit the regenerated `backend/.sqlx/` files.

### Browser acceptance

Run setup and install Chromium once, then run one command from the repository root:

```sh
bun run setup
bunx playwright install chromium
bun run acceptance
```

`.github/workflows/acceptance.yml` runs `bun run acceptance` on pushes to `main` and pull requests, cancels superseded runs, sets up Bun, root and frontend dependencies with frozen lockfiles, Rust with backend cache, and Playwright Chromium with system dependencies, uploads `acceptance/artifacts/` on failure with 7-day retention, and stops Compose services afterwards.

**What the command does:**

- Starts PostgreSQL and Mailpit through Docker Compose when they are not already running.
- Recreates the dedicated `starter_acceptance` database and clears Mailpit for a clean run.
- Starts the Axum backend configured with Mailpit SMTP settings and the Vite frontend.
- Drives headless Chromium against the real same-origin `/api` path at 390px and 1440px; core auth, product, admin, monitoring, database, and SMTP flows run against the real stack, while specific loading and error states use Playwright request interception (for example simulated resend-verification `503`, `500`, and `401` responses). The forgot-password, reset-password, and verify-email journeys read real emails through the Mailpit HTTP API; the verify-email journey backdates the cooldown token row, sends a real resend, waits for the fresh Mailpit verification message, and updates the link used by the signed-in verification step.
- Stops the processes and services it started and exits non-zero on any failure.
- Requires ports `3000`, `5173`, `1025`, and `8025` to be free.
- Raises `AUTH_IP_MAX_REQUESTS` to `1000` because isolated browser contexts share the loopback address; all other defaults and the real throttle implementation remain active.

**Coverage:**

| Area | What is covered |
| --- | --- |
| Onboarding | Vietnamese setup screen at `/setup` after `/` redirect at 390px/1440px, validation errors, admin creation with automatic sign-in to the configured product home, setup hidden after completion |
| Design system | shadcn token background, foreground, and Geist font on the root; computed typography for shadcn buttons, fields, descriptions, badges, and field errors; shadcn Chart (Recharts) monitoring history charts; `login-01`/`signup-01` centered cards at 390px/1440px; shared signed-in sidebar and site header on product routes, `/change-password`, and the admin workspace at 390px/1440px with the mobile sheet at 390px, product route labels, permission-gated admin navigation with active states, user menu email/change-password/sign-out, leave-admin action states, and no admin navigation in the product area; field error `role="alert"` and `aria-describedby` wiring; loading/`aria-busy` states across auth, setup, admin, product, and monitoring |
| Admin | Normal product session cannot call admin APIs; `/admin` requires a fresh admin sign-in; permission catalogue, built-in roles, role-name validation, create/edit/delete custom role using template permissions, URL navigation between roles and users, User search, role assignment, protected-owner/last-admin rejection, member admin-login `403 forbidden`, server `403 forbidden` |
| Monitoring | "Giám sát" inside `/admin/monitoring` with permission matrix at 390px/1440px, overview contract and `no-store`, Vietnamese status/KPI labels, green/warning/critical alert states with Vietnamese copy, history charts and 5m/15m/1h window switching, process/database pool telemetry panel, database operations table with live update after a role create and empty state, auth outcome panel with live counter update, background task panel with pending/healthy/error states, endpoint table, 5-second polling with pause/resume, inactive-view polling stop while another admin section or the product page is active, loading/empty/error/stale states, re-login after leaving admin, no sensitive data |
| Auth | `/` redirect gate to `/setup`, `/login`, or the configured product home; `/login` and `/register` routes with mode switch; guarded product home redirect with validated internal `next` and ignored external `next`; registration with automatic sign-in and Vietnamese validation, generic session/auth error handling; forgot-password link, `/forgot-password` screen validation, loading state, generic confirmation for known and unknown emails, Mailpit reset email capture with fragment link and expiry, unavailable message; `/reset-password` from the real Mailpit fragment link with requirements and confirmation, missing/malformed/expired/used token states, browser confirmation mismatch preserving input without a request, weak/common password validation reusing the same link, loading state, Argon2id password update with old password rejected and new password signing in, signed-in reset completing without a new or refreshed session, a second browser context signed out with the expiry notice on its next request after reset, success notice on sign-in, and reserved route rejection; `/verify-email` missing/malformed token states without a request, Mailpit verification email capture with 24-hour fragment link, the signed-in unverified notice above product content and on `/change-password`, resend simulated 503/generic error mapping, backdated-cooldown real resend with fresh Mailpit message and link update, sent confirmation, 59s/60s cooldown button state, simulated 401 session-expired redirect with signed-out cookie state, notice removal after verification, and signed-in verification refreshing the User and continuing to the product with the verified state surviving refresh, signed-out verification with a sign-in link and no session, reused and expired link invalid copy, and reserved route rejection; `/change-password` signed-out redirect, shared sidebar/user-menu entry, shared sidebar and site header at 390px/1440px, shadcn controls and ARIA wiring, mismatch and wrong-current preservation, weak/common validation, loading/disabled submit, success notice with home link, current admin-scoped session retained, second context revoked on its next request, old password rejected and new password signing in, lockout mapping, secret-free overview and backend log, and reserved route rejection |
| Product sample (product-owned) | Notes sample journeys under `acceptance/product/notes/` cover the shared signed-in sidebar/site header, mobile sheet, user menu, and no admin navigation, plus no-access panel without `notes:read`, session bootstrap isolation, loading/error/expiry, create/list/delete, sign-out/sign-in, and two-user isolation at 390px/1440px |
| Isolation | Two isolated browser contexts: each User sees only their own product data and cannot delete the other User's Note |

**Artifacts:** each run clears and regenerates `acceptance/artifacts/`:

| Artifact | Contents |
| --- | --- |
| `result.json` | Machine-readable pass/fail scenario and check output |
| `screenshots/` | 390px and 1440px views: onboarding, admin login, admin roles, admin users, admin permission denials, monitoring, rejections, hidden controls, validation, Notes, login error, isolation |
| `traces/` | Playwright traces for onboarding, admin, monitoring, auth, change-password, verify-email, product main, and isolation runs |
| `videos/` | `onboarding-1440.webm`, `admin-1440.webm`, `monitoring-1440.webm`, `auth-1440.webm`, `change-password-1440.webm`, `verify-email-1440.webm`, `main-1440.webm` |
| `logs/` | Backend and frontend logs |

Artifacts are ignored in `.gitignore`. Set `ACCEPTANCE_HEADED=1` to watch the browser.

### Measuring performance

For repeatable onboarding and inner-loop measurements, run `bun run benchmark` from the repository root after `bun run setup`, with ports 3000 and 5173 free, Docker available, and `sqlx-cli` installed (needed by the onboarding migration phase). It measures warm `bun run check:fast` total and per-step durations (including frontend unit tests) and onboarding wall-clock on a fresh temporary `git archive` copy of HEAD (setup, `bun run db:migrate`, and `bun run dev` readiness at `/api/health` and the frontend), records machine/date metadata and cold/warm conditions, remaps the temporary Compose project to allocated free ports, refuses busy ports or existing Compose project resources without touching other projects, and cleans up temporary copies, containers, volumes, networks, processes, and ports even on failure. `--only inner-loop` or `--only onboarding` runs one section. The plan, measurement, metadata, formatting, port, Docker-project, and cleanup modules live under `scripts/benchmark/` with colocated tests; the first baseline is recorded in [quality-bar.md](agents/quality-bar.md#recorded-baseline).

Measure backend changes repeatedly with the same release build, real PostgreSQL, representative endpoints, and the monitoring dashboard:

1. **Start real PostgreSQL and provision a disposable database.** Use Docker Compose and a dedicated database so benchmark data does not touch development rows:
   ```sh
   docker compose up -d --wait postgres
   docker compose exec -T postgres psql -U starter -d postgres \
     -c "drop database if exists starter_benchmark with (force)" \
     -c "create database starter_benchmark"
   ```
2. **Build and run the release backend against that database.** Release builds matter because debug builds distort CPU and latency:
   ```sh
   cd backend
   cargo build --release
   DATABASE_URL=postgres://starter:starter@127.0.0.1:5432/starter_benchmark \
   BIND_ADDR=127.0.0.1:3000 APP_ORIGIN=http://localhost:5173 COOKIE_SECURE=false \
   AUTH_IP_MAX_REQUESTS=1000 METRICS_BIND_ADDR=127.0.0.1:9100 \
   ./target/release/app-backend
   ```
   Migrations run on startup. Onboard an admin or register benchmark Users, then capture a valid session cookie and keep it out of logs and reports. Raising `AUTH_IP_MAX_REQUESTS` is required for sign-in measurements because the default per-IP throttle is intentionally low; keep it high only in the benchmark environment.
3. **Warm up, then load each representative endpoint separately.** Record a short warm-up, run the same duration and concurrency before and after a change, and use a single load generator on the same host or network:
   - **Health baseline:** `GET /api/health` measures the routing and HTTP stack without PostgreSQL or auth overhead, isolating the load generator's ceiling.
   - **Sign-in with Argon2id:** `POST /api/auth/login` with a valid email and password exercises password verification and session creation; this is CPU-bound and shows the cost of credential hashing.
   - **Current User:** `GET /api/auth/me` with the session cookie exercises session loading and effective-permission lookup.
   - **Notes list and create:** `GET /api/notes` and `POST /api/notes` with the session cookie and `POST` body `{"title":"benchmark","body":"payload"}` exercise permission checks and database reads/writes.
   - **RBAC:** `GET /api/roles`, `GET /api/permissions`, and `GET /api/users?email=bench` with an admin session exercise permission extraction and RBAC queries.

   Use a load-testing tool such as `oha` or `k6`. For example, a health baseline with `oha`:
   ```sh
   oha -z 30s -c 16 http://127.0.0.1:3000/api/health
   ```
   For authenticated or unsafe endpoints, send the same origin, session cookie, CSRF header, and JSON body a browser would:
   ```sh
   oha -z 30s -c 8 \
     -H 'Cookie: session=<session-value>' \
     -H 'Origin: http://localhost:5173' \
     -H 'X-CSRF: 1' \
     -m POST -H 'Content-Type: application/json' \
     -d '{"title":"benchmark","body":"payload"}' \
     http://127.0.0.1:3000/api/notes
   ```
   A `k6` script can issue the same requests with `http.get`/`http.post`, checks, and thresholds; keep the endpoint set identical between runs. Use a fresh User or unique Note titles per run so write measurements do not collide on validation or storage.
4. **Read the dashboard and Prometheus data.** Sign in at `/admin` as a `monitoring:read` User and open "Giám sát" during the run. Use the KPI cards and charts for request rate, p50/p95/p99 latency, 5xx rate, in-flight requests, CPU, memory, and pool utilization; inspect the endpoint table for per-route p95 and 429/5xx counts, the database operations table for query latency and errors, the auth panel for sign-in/registration outcomes, the background task panel for session cleanup, and the alert panel for critical or warning states. Switch between 5 phút, 15 phút, and 1 giờ to compare bursts with recent history; alerts evaluate the live snapshot and clear after recovery. Scrape `GET http://127.0.0.1:9100/metrics` for the same Prometheus counters, histograms, and gauges when comparing runs externally. Keep monitoring, health, readiness, and `/metrics` traffic out of load results because the backend excludes them from HTTP metrics. Compare runs only when the build, database dataset size, load profile, and host conditions match, and treat the alert thresholds ([Monitoring](#monitoring)) as starting points rather than pass/fail gates.

### Checks

The feature-by-feature acceptance checklist lives in [FEATURES.md](FEATURES.md).

**CI workflows:** `.github/workflows/` runs `backend.yml` (format, Clippy, and tests against PostgreSQL 19), `frontend.yml` (lint, typecheck, unit tests, build, and root harness checks), `acceptance.yml` (browser acceptance with artifacts on failure), `production.yml` (production image build and smoke on pull requests, pushes to `main`, and `v*.*.*` tags, with GHCR publishing on `main` and tag pushes only), `sample-product.yml` (fresh and previous-release sample product checks with full history and tags), `dependency-audit.yml` (Cargo and root/frontend Bun lockfile audits), and `commitlint.yml`. All run on pushes to `main` and pull requests and cancel superseded runs; the production workflow also runs on `v*.*.*` tag pushes and publishes images only after the smoke passes on a `main` or `v*` push, the acceptance workflow uploads artifacts on failure with bounded retention, and the dependency audit also runs weekly and on demand. The acceptance, dependency audit, and production workflows declare `contents: read` permissions, and the production job adds `packages: write` for GHCR publishing.

**Root check commands** — from the repository root after `bun run setup`. Backend steps need PostgreSQL running and `backend/.env`; `bun run check` also needs `sqlx-cli` and a reachable database for its SQLx prepare check.

```sh
bun run check:fast
bun run check
```

`bun run check:fast` is the product-developer inner loop: backend formatting (`cargo fmt --all -- --check`), the backend product test target (`cargo test --all-features --test product`), and frontend lint, typecheck, and unit tests. `bun run check` is the full local pre-merge check: the backend and frontend CI checks plus the SQLx prepare check, namely backend formatting, Clippy with warnings denied, all backend tests, the SQLx prepare check (`cargo sqlx prepare --check -- --all-features` using `DATABASE_URL` from the environment or `backend/.env` with `SQLX_OFFLINE=false`), frontend lint, typecheck, unit tests, and build, and root tests. Both run their steps sequentially from `scripts/check.ts` (plan and the step runner live under `scripts/check/`), stop at the first failure, name the failing step and command, and exit non-zero. Browser acceptance, the production smoke, and the sample product check remain explicit commands outside `bun run check` (`bun run acceptance`, `bun run production`, `bun run sample-product`). Regular backend steps inherit the process environment, and cargo and SQLx read `backend/.env` in the backend directory, so local development compiles checked queries against the live database while CI keeps `SQLX_OFFLINE=true`.

**Backend** — needs PostgreSQL running and `backend/.env` (both prepared by `bun run setup`; `DATABASE_URL` is loaded automatically). Each test creates an isolated database.

```sh
cd backend
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
```

**Frontend:**

```sh
cd frontend
bun run lint
bun run typecheck
bun run test
bun run build
```

`bun run test` runs the colocated pure-logic `*.test.ts` unit tests beside their modules; `bun run typecheck` runs `tsc -b`.

**Root harness:**

```sh
bun run test
```

The command runs the root harness checks under `acceptance/` (including the frontend import ownership contract and its violating fixtures) and the setup/dev/SQLx helper, `bun run check:fast`/`bun run check` step-order/failure/environment, `bun run benchmark` option/measurement/metadata/formatting/readiness/port/Docker-project/cleanup, shared product generator/Notes-removal, `bun run init` flag/refusal/contract/change-scope, and `bun run feature:new` flag/refusal/duplicate/generated-slice/change-scope, and `bun run production` option, port/subnet selection, env rendering, Compose argument, header/CSP/redirect validation, cleanup-ordering, and failure-reporting tooling unit tests under `scripts/`.

**Sample product check:**

```sh
bun run sample-product
```

The command runs two checks in temporary copies and leaves the working tree unchanged. The fresh check copies the current files, applies the documented forward-only Notes removal and the shared product generator from `scripts/product/`, adds a generic `projects:read` product feature (route, permission granted to `member`, page, migrations, and product tests), fails if any template-owned file changed or a published migration was edited/deleted, regenerates the SQLx offline cache against a freshly migrated throwaway database, then runs the sample product's backend checks, frontend lint and build, and root checks. From the second release onward, the upgrade check uses the previous release tag when one is reachable (skipping only on the first release tag with a clean tree): it creates the sample product from that tag, migrates its database with existing Users, Roles, and `projects` data, merges the candidate with a merge commit while failing on any conflict in a template-owned file and resolving product-owned or generated cache conflicts, applies the shared product frontend generator so product-owned generated frontend files satisfy the current route-label and shadcn contract, applies candidate migrations to the existing database, regenerates the SQLx offline cache instead of merging it, starts the upgraded backend against that database, verifies the existing data, and runs the upgraded backend checks, frontend lint and build, and root checks. Only product-owned files, new migrations, and generated `backend/.sqlx/` cache files may change; failures name the failing step, and the check removes its temporary copies and throwaway databases. `.github/workflows/sample-product.yml` runs the same command in CI with PostgreSQL 19 and fetches full Git history and tags.

**Production smoke:**

```sh
bun run production
```

Requires Docker with Compose and Playwright Chromium (`bunx playwright install chromium`). Builds the production images from current source, runs the standalone TLS and external-proxy HTTP-only stacks on isolated ports and unused subnets with generated throwaway secrets, verifies TLS/redirect/headers/CSP/SPA/API/migrations/non-root/port isolation and trusted-proxy throttling, loads the SPA in a headless browser, and removes containers, volumes, networks, temporary files, and browser processes on success or failure. `--help` prints usage; script tests under `scripts/production/` run with `bun run test` without Docker. See [Production deployment](#production-deployment).

### Downstream products

A **Template** is this upstream repository. A **Downstream product** shares its Git history, keeps its features in product-owned areas, and takes Template updates by merging tagged Template releases.

#### Ownership and extension surface

| Area | Owner | Extension surface |
| --- | --- | --- |
| `backend/src/product/` | Downstream product | Yes: backend product module contract |
| `frontend/src/product/`, `frontend/public/` | Downstream product | Yes: frontend product module contract and its public assets |
| `backend/tests/product/`, `acceptance/product/` | Downstream product | No: product backend and browser acceptance tests |
| New `backend/migrations/<UTC timestamp>_<description>.sql` files | Downstream product | No: append-only product migrations |
| Configuration variables and required upgrade steps | Template | Yes: changes to required setup or upgrade steps |
| Everything else | Template | No: shared code, published migrations, `backend/.sqlx/`, template tests, acceptance harness, docs, CI, and tooling |

Template code depends on product-owned modules only through the extension surface: the backend product module exports (`routes`, `ProductDatabaseOperation`, `ProductPermission`, and permission wrapper types implementing the Template `RequiredPermission` trait, re-exported from `backend/src/product/`) and the frontend `defineProductModule` contract (`name`, `pageTitle`, `logo`, `homePath`, `permissionLabels`, `authCopy`, and `routes`, each route with a required non-empty navigation `label`). Product features add modules, permissions, database operations, routes, and labels through these exports; `bun run feature:new <slug> [--label <label>]` scaffolds one complete slice in the product-owned areas described under [Create a product](#create-a-product). While the version is below 1.0, a breaking change to the extension surface, configuration, or required upgrade steps raises the minor version; compatible changes and fixes raise the patch version. Template and product migrations share one history: template migrations must never assume a product migration has not run and must not reference product tables.

#### Create a product

Create an empty repository on GitHub, clone the Template, and adopt the clone in one command from the repository root so Git shares history:

```sh
git clone https://github.com/0xd33p/rust-monorepo-template.git my-product
cd my-product
bun run adopt <product-repository-url>
```

`bun run adopt <product-repository-url>` requires one non-empty product repository URL that differs from the Template origin, a clean worktree (no staged, unstaged, or untracked changes), an `origin` remote pointing to the Template (compared after normalizing http/https/ssh and `.git` suffixes; set `ADOPT_TEMPLATE_URL` to override the expected Template origin for a mirror), no existing `template` remote (not already adopted), and at least one reachable release tag on the Template origin (`vX.Y.Z` tags are read with `git ls-remote --tags origin`; the latest semantic version wins and non-release tags are ignored). It refuses every unsafe state before changing any Git state and names the problem. On success it renames `origin` to `template`, sets the `template` push URL to `DISABLED`, adds the product repository as `origin`, creates `main` at the latest release tag, pushes `main` to `origin`, and prints the next steps (`bun run setup`, `bun run init`, `bun run dev`); if a Git step fails, it exits non-zero and names the failing step.

The same shared-history setup manually, using the latest `vX.Y.Z` release tag in place of `<release-tag>`:

```sh
git clone https://github.com/0xd33p/rust-monorepo-template.git my-product
cd my-product
git checkout -B main <release-tag>
git remote rename origin template
git remote set-url --push template DISABLED
git remote add origin <product-repository-url>
git push -u origin main
```

`DISABLED` is a non-existent push URL that makes accidental pushes to the Template fail; fetch releases and tags explicitly with `git fetch template --tags`. Do not use GitHub's "Use this template" action or a squashed import: both discard the shared history needed to merge later releases.

After creating the product repository, run `bun run setup` (needs PostgreSQL and `sqlx-cli`), then initialize the clean starter product from the repository root:

```sh
bun run init
bun run init --name "Công ty Hòa Bình" --route /invoices --label "Hóa đơn"
```

`bun run init` accepts optional `--name`, `--route`, and `--label` flags with working Vietnamese defaults (`Sản phẩm của tôi`, `/starter`, `Trang chính`, `starter:read`, `Xem trang chính`, default Vietnamese auth copy, and `/logo-square-light.svg`). It refuses a dirty worktree, an already initialized product whose Notes sample is gone, a missing `sqlx-cli`, malformed flags or invalid/reserved routes, and missing, invalid, or unreachable `DATABASE_URL` before changing any file. Using the shared product modules it removes the Notes sample forward-only, adds timestamped removal and `starter:read` permission migrations (granted to `admin` and `member`), installs one working starter feature with a runtime query, backend route/guard/permission/database operation, product tests, frontend page and product module registration, and acceptance product config and index, then applies migrations, regenerates `backend/.sqlx/` against the live database with `SQLX_OFFLINE=false`, verifies a clean `SQLX_OFFLINE=true` build (`cargo check --all-targets --all-features`), reports the product-owned and new files changed, and leaves them uncommitted for review. It changes no template-owned files.

Add features to a clean template checkout or an initialized product with the same shared generator:

```sh
bun run feature:new invoices
bun run feature:new invoices --label "Hóa đơn"
```

`bun run feature:new <slug> [--label <label>]` validates a lowercase slug, derives the route `/<slug>` (underscores become hyphens) and permission `<slug>:read`, uses slug-based default route and permission labels (permission labels use the Vietnamese `Xem` prefix) when `--label` is omitted, and refuses invalid, reserved, or duplicate permission, route, module, frontend-page, test-module, database-operation, acceptance-config, or permission-migration registrations before changing any file. It writes only product-owned areas and one new UTC second-precision timestamped permission migration granting `admin` and `member`; adds the permission-guarded backend route module that records its database operation in monitoring with a runtime query (so `backend/.sqlx/` is unchanged), the backend product test wired into the product test target, the frontend page using `ProductRouteProps` and `useProduct` registered with its navigation and permission labels, and the acceptance product config entries; preserves existing routes, labels, auth copy, permissions, and features; prints the changed files and next steps; and leaves the changes uncommitted for review.

#### Take a Template update

Take one tagged Template release at a time in a dedicated pull request, separate from product feature work:

```sh
git fetch template --tags
git switch main
git pull --ff-only origin main
git switch -c chore/template-v0.2.0
git merge --no-commit v0.2.0
```

Resolve conflicts, regenerate `backend/.sqlx/` against the migrated database with `bun run db:prepare` (see [SQLx offline cache](#sqlx-offline-cache)) instead of editing or hand-merging generated files, then finish the merge with its default message and run the product checks:

```sh
git add -A
git commit --no-edit
```

Push the branch and open the pull request. Merge it with a merge commit; never squash or rebase a Template update. The default merge message `Merge tag 'v0.2.0' into ...` is ignored by commitlint locally and in CI. Template updates use a merge commit because it records the tagged release as a second parent. Rebasing or squashing an update discards that parent, so Git no longer knows which Template release the product contains, the next update replays the same history, and resolved conflicts can return. All other work, in the Template and in Downstream products, keeps the rebase rule.

#### Release a Template version

Release only after all checks pass on `main`, including `bun run sample-product` (and its CI workflow), which proves the candidate upgrades a product created from the previous release tag. Tag the semantic version (`git tag -a vX.Y.Z -m vX.Y.Z`) and publish a GitHub Release whose notes cover:

- **Security fixes:** advisories addressed, dependency updates, and any accepted audit exceptions.
- **Migrations:** new Template migrations and what a product migration must do.
- **Configuration:** added, changed, or removed environment variables.
- **Extension surface:** product module contract, configuration, or upgrade-step changes, and whether the version is minor or patch.
- **Required product actions:** concrete steps before or after merging, such as SQLx cache regeneration, permission or data migration, environment changes, or repository settings.

#### Migrations

Published migrations are append-only in both repositories: never edit or delete a migration that has been applied. Add migrations with a real UTC timestamp to the second (`YYYYMMDDHHMMSS_description.sql`), not sequence-style suffixes, so Template and product migrations rarely collide. Template migrations that add required columns use defaults to backfill existing rows (for example, `users.password_version` defaults to `1`). SQLx 0.9 applies unapplied migrations even when their version is lower than the latest applied migration, so a Template migration older than an applied product migration still applies. Regenerate `backend/.sqlx/` with `bun run db:prepare` after a merge or a removal.

#### Shared and emergency fixes

Fix shared defects in the Template first, release the fix, and take the tagged release in the Downstream product through the normal update pull request. For an emergency, a Downstream product may apply the fix locally first, then submit the same change to the Template; when the Template release arrives, take the Template version and remove the local duplicate.

### Removing the Notes sample

Notes is a disposable sample proving the path from React through Axum and SQLx to PostgreSQL. Remove it forward-only: keep every published migration, including `backend/migrations/20261227000003_create_notes.sql`, and never reset a deployed database to match a shortened history. `bun run init` performs this procedure in the working tree on a clean checkout, regenerates the SQLx cache, verifies the offline build, and leaves the product-owned and new files uncommitted for review.

1. **Backend product module:** delete `backend/src/product/notes/` and `backend/tests/product/`; remove Notes routes, permissions, guards, and database operations from `backend/src/product/`, and add the replacement feature and its tests under those product-owned paths. Template feature code and template tests need no edits.
2. **Forward migration:** add `backend/migrations/<UTC timestamp>_remove_notes.sql` using this SQL, which SQLx executes in the migration transaction:
   ```sql
   alter table role_permissions disable trigger role_permissions_protect_builtin;

   delete from role_permissions
   where permission_code like 'notes:%';

   delete from permissions
   where code like 'notes:%';

   drop table notes;

   alter table role_permissions enable trigger role_permissions_protect_builtin;
   ```
   The trigger is disabled only inside the migration transaction and restored before commit, so the application gains no reusable bypass. Fresh databases apply the original Notes migration and then this removal; existing databases apply only the removal, preserving Users, custom Roles, and unrelated grants while removing built-in and custom `notes:*` grants, `notes:*` permissions, and the `notes` table. Built-in Role protection is active again immediately after the transaction.
3. **Feature permission and UI:** add any new product permission in another product migration (insert into `permissions`, grant `admin`, and grant `member` only for ordinary permissions), register its backend route and guard in `backend/src/product/`, and configure its route, home path, permission labels, auth copy, branding, and public assets under `frontend/src/product/` and `frontend/public/`. Delete `frontend/src/product/notes/` and replace product-owned acceptance files under `acceptance/product/`.
4. **SQLx cache:** after deleting Notes queries, regenerate the offline cache against the migrated database with `bun run db:prepare` and verify it with `bun run db:check` instead of editing generated files by hand (see [SQLx offline cache](#sqlx-offline-cache)); a clean build with `SQLX_OFFLINE=true` must pass.
5. **Verify:** run the backend and frontend checks above; `/api/health`, `/api/ready`, auth, RBAC, admin, and monitoring remain working. From the repository root, `bun run sample-product` repeats this procedure in a temporary copy, regenerates the SQLx cache, and runs the sample product's backend, frontend, and root checks without touching the working tree; `bun run init` performs the same removal, starter feature installation, cache regeneration, and offline build verification in the working tree.

## 9. Future Considerations / Roadmap

- `notes:update` is seeded in the permission catalogue but has no route yet; Note editing is not built.
- The monitoring screen shows the live HTTP snapshot, computed critical/warning alerts, bounded history charts and window selector, process and database pool telemetry, database operation telemetry, auth outcome counters, session cleanup status, and endpoint breakdown; alert thresholds remain code constants until a follow-up makes them configurable.
- Out of MVP auth scope: MFA, passkeys, OIDC, and social login.
- Ownership transfer stays an operator CLI/SQL action; no API endpoint.
- Per-IP throttling is process-local; horizontal scaling needs a shared store.
- Setup has no API reset; recovery uses the operator CLI, SQL, or database access.

## 10. Project Identification

- **Project Name:** Notes Starter
- **Repository URL:** <https://github.com/0xd33p/rust-monorepo-template>
- **Primary Contact/Team:** Repository maintainers
- **Date of Last Update:** 2026-12-30

## 11. Glossary / Acronyms

### Domain language

**Template**: This upstream repository; it owns the shared foundation (authentication, sessions, CSRF, throttling, RBAC, first-run setup, monitoring, admin portal, CI, and shared tooling) and publishes tagged releases.
_Avoid_: starter, boilerplate, upstream package.

**Downstream product**: A product repository that shares Git history with the Template, owns its features, permissions, routes, navigation, branding, copy, tests, and append-only migrations in product-owned areas, and takes Template updates by merging tagged releases.
_Avoid_: consumer app, fork, derived copy.

**Note**: A text entry with a title and body, owned by exactly one user.
_Avoid_: memo, item, card.

**User**: A person who registers and signs in to create and manage notes.
_Avoid_: account.

**Email verification**: Confirmation that a User controls their email address, recorded in `users.email_verified_at`; registration creates an unverified User and the emailed link verifies them.
_Avoid_: account activation, email confirmation.

**Role**: A named set of permissions, built-in (`admin`, `member`) or custom, assigned to Users through `user_roles`.

**Protected owner**: The instance's recorded owner in `instance_setup.owner_user_id`; cannot be demoted below `roles:manage` or deleted through the API.

### Acronyms

| Term | Meaning |
| --- | --- |
| API | Application Programming Interface |
| CSRF | Cross-Site Request Forgery |
| MVP | Minimum Viable Product |
| RBAC | Role-Based Access Control |
| SPA | Single-Page Application |
| TLS | Transport Layer Security |

## 12. Architectural Decisions

- **Foundation packaging**: the foundation is not split into published crates or npm packages. Authentication, RBAC, setup, monitoring, migrations, and the admin portal share application state and one PostgreSQL schema, so package extraction would add versioning and release overhead before a second Downstream product proves the interfaces; Downstream products share Git history and merge tagged Template releases instead.
- **Auth**: local email and password with opaque server-side sessions in PostgreSQL (`axum-login`, `tower-sessions`, `tower-sessions-sqlx-store`); the SPA never holds tokens. Logout revokes only the current session. Sessions store the User's `password_version`; password reset increments it and revokes every pre-existing session on its next request, while signed-in password change increments it, updates only the current session's version (keeping its admin scope), and revokes every other session on its next request. Sessions expire after 7 days idle and 30 days absolute, both configurable. Email-based password reset, email verification (verified state, 24-hour single-use fragment link, verify endpoint, `/verify-email` screen, signed-in unverified notice, resend with a 60-second cooldown, and 24-hour housekeeping deletion of unverified Users while verified Users are preserved), and signed-in password change are built. OIDC, MFA, and passkeys are out of MVP scope.
- **Request security**: cookies are `HttpOnly`, `Secure` outside local HTTP, `SameSite=Lax`, `Path=/`, with no `Domain`. Unsafe methods require same-origin `Origin` or `Sec-Fetch-Site` checks plus a custom header; no cross-origin CORS is enabled.
- **Password and login**: Argon2id; passwords are 15-128 characters with a common-password blocklist and no composition or rotation rules. Sign-in failures are generic (a dummy Argon2id verification equalizes unknown emails) and throttled per resolved client IP (process-local; forced to the TCP peer unless the peer matches `TRUSTED_PROXIES`) and per User (persisted temporary lockout); locked attempts return `429 rate_limited`.
- **Ownership**: every Note belongs to one User. Every query is scoped to the signed-in User, and another User's Note is reported as `404`. Permissions gate the verb and never bypass ownership.
- **RBAC**: flat Core RBAC only—no role hierarchy, constraints, wildcard permissions, or external policy engine. `roles:manage` is a normal permission grantable to custom roles and `admin`, never `member`; built-in roles are protected in the database, and role and user-role mutations lock `instance_setup` to preserve at least one `roles:manage` holder. The protected owner cannot be demoted below `roles:manage` or deleted through the API; ownership transfer is an operator CLI/SQL action only.
- **First-run setup**: one durable singleton setup state, no API reset, and no default credentials. Onboarding is available only while setup is pending and creates the first admin directly through the UI. Setup is permanently disabled after completion even if all admins disappear, and records the first admin as the protected owner.
- **Frontend routing**: `/` is a redirect gate to `/setup`, `/login`, or the configured product home path; auth screens live at `/login` and `/register`; the product module registers product routes and home path, and `next` restores only validated registered product paths after sign-in. Setup, login, registration, forgot-password, reset-password, verify-email, change-password, root, and `/admin` routes are reserved. Redirects use `replace`. Route guards are UX only; the API remains the authorization boundary. `/admin` keeps its own login gate and admin scope.
- **Design system adoption**: Tailwind CSS v4 and shadcn/ui Base UI (Nova preset, neutral CSS variables, Geist font, Lucide icons) with the shadcn Chart primitive (Recharts) are the only frontend styling system, installed from public npm with no package-registry token; every screen, including monitoring, uses CLI-installed shadcn primitives and Tailwind, `frontend/src/index.css` is the single CLI-default stylesheet, and no legacy design system, legacy CSS layers, legacy root class, or per-screen CSS files remain. Vendored shadcn files keep their upstream effects; template-authored React code stays effect-free. Current covered screens and acceptance criteria live in [FEATURES.md](FEATURES.md).
- **API errors**: stable English `code` plus English `message`; the UI maps codes to Vietnamese copy. Permission failures use `forbidden`, distinct from `csrf_failed`, and are checked before input validation. One `{ "error": ... }` envelope is used across all routes instead of `application/problem+json`.
- **Delete UX**: deletion requires an inline two-step confirmation, with no optimistic removal.
- **Production deployment**: production artifacts are multi-stage Dockerfiles, a Caddy web image with standalone automatic TLS or HTTP-only external-proxy mode, and a production Compose stack beside the development compose. A dedicated network subnet drives trusted-proxy trust; required env values fail fast; image tags are configurable for published GHCR images; Caddy and the backend each own their response security headers without clobbering the other. Coolify/external proxy deployments route the domain to web port 8080 and trust the platform proxy CIDR in both Caddy and the backend. `bun run production` builds and smoke-tests both modes on isolated ports and subnets with temporary secrets, then cleans up. `.github/workflows/production.yml` runs that smoke on pull requests, `main`, and `v*.*.*` tags, and publishes the smoke-tested images to GHCR on `main` and tag pushes only.
