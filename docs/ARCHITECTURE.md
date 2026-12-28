# Architecture

> **Keep this file lean.** Record only what is important, durable, and non-obvious enough to change how someone understands or changes the system. This is a living map, not a changelog or a specification: write the fewest words that carry the decision, merge or rewrite entries as the system changes, and delete anything that is no longer true. Feature behaviour belongs in issues and specs; hard-to-reverse trade-offs and rejected alternatives belong in `docs/adr/`. When in doubt, leave it out.

## Project Structure

```text
.
├── backend/                  # Rust/Axum API package (notes-backend)
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── .env.example
│   ├── .sqlx/                # Committed SQLx offline query cache
│   ├── migrations/           # SQLx migrations applied on startup
│   ├── src/
│   │   ├── main.rs           # Process startup, cleanup task, server, shutdown
│   │   ├── lib.rs
│   │   ├── app.rs            # Router composition, session/auth layers, tracing
│   │   ├── config.rs         # Environment configuration
│   │   ├── cli/              # Operator CLI (`admin grant <email>`)
│   │   ├── db.rs             # PostgreSQL pool, SQLx and session-store migrations
│   │   ├── csrf.rs           # Same-origin and X-CSRF protection for unsafe /api
│   │   ├── error.rs          # Shared JSON error envelope
│   │   ├── extract.rs        # ApiJson wrapper mapping malformed JSON to bad_request
│   │   ├── state.rs          # Shared application state
│   │   ├── shutdown.rs       # Ctrl+C and SIGTERM handling
│   │   ├── background.rs     # Background task lifecycle and session cleanup
│   │   └── features/
│   │       ├── mod.rs
│   │       ├── auth/         # Registration, sign-in, password policy, sessions, throttling, me, logout
│   │       ├── health/       # GET /api/health and GET /api/ready
│   │       ├── notes/        # Permission-gated, owner-scoped Note create, list and delete
│   │       ├── rbac/         # Permission catalogue, extractor, effective permissions, role and user-role management API
│   │       └── setup/        # First-run setup status, token validation and admin onboarding
│   └── tests/
│       ├── common/           # Shared HTTP-seam test harness
│       ├── api.rs            # Health, readiness, unknown route
│       ├── register.rs       # Registration, email/cookie/storage checks
│       ├── login.rs          # Sign-in, generic failure, rotation, concurrent sessions
│       ├── password_policy.rs
│       ├── password_rules.rs # DB-free password-policy tests
│       ├── session.rs        # Me, logout, session revocation
│       ├── session_lifetime.rs # Idle/absolute expiry and cleanup task
│       ├── security.rs       # CSRF acceptance/rejection
│       ├── notes/            # Note create, validation, listing, deletion, CSRF and schema
│       ├── rbac/             # Permission catalogue, schema, backfill and route gating
│       ├── setup/            # Onboarding HTTP flow, migration, config and startup warnings
│       ├── admin_cli/        # Operator CLI process tests against real PostgreSQL
│       ├── throttle.rs       # Per-IP auth throttling, per-User lockout and recovery
│       ├── logging.rs        # Sensitive input is omitted from logs
│       └── background.rs
├── frontend/                 # React + TypeScript SPA (Vite, Oxlint)
│   ├── src/
│   │   ├── main.tsx          # Bootstrap session and initial Notes check before render
│   │   ├── App.tsx           # Auth screen, signed-in shell or session error
│   │   ├── api/client.ts     # Same-origin fetch, error envelope parsing, ApiError
│   │   ├── api/auth.ts       # Auth client with X-CSRF header
│   │   ├── api/notes.ts      # Notes client
│   │   ├── auth/             # AuthScreen, SessionErrorScreen, SignedInShell, error map, styles
│   │   ├── setup/            # Vietnamese first-run SetupScreen and error map
│   │   ├── notes/            # NotesScreen, composer, list, delete confirmation, error map, styles
│   │   ├── admin/            # Vietnamese role and user-role management screen, permission catalogue, error map
│   │   ├── App.css
│   │   └── index.css
│   ├── public/favicon.svg
│   ├── index.html
│   ├── vite.config.ts        # /api proxy to 127.0.0.1:3000
│   ├── package.json
│   └── tsconfig*.json
├── acceptance/                # Playwright browser acceptance against the real stack
│   ├── run.ts                # Single-command stack + scenario orchestration
│   ├── stack.ts, process.ts  # Starts and stops PostgreSQL, backend, frontend
│   ├── journey.ts, recording.ts # 390px and 1440px journeys, trace/video capture
│   ├── onboarding.ts         # First-run setup journey at 390px and 1440px on a clean database
│   ├── admin.ts, admin/      # Role, user-role and permission-gating journeys at 390px and 1440px
│   ├── isolation.ts          # Two isolated contexts and ownership checks
│   ├── ui.ts, assertions.ts, config.ts
│   └── artifacts/            # Ignored result.json, screenshots, traces, video, logs
├── compose.yaml              # PostgreSQL 19 development service
├── docs/
│   ├── ARCHITECTURE.md       # This file
│   ├── FEATURES.md           # Manual acceptance checklist of product features
│   └── agents/               # Issue-tracker, triage, and domain workflow docs
├── .github/workflows/        # Backend, frontend, and commitlint CI
├── AGENTS.md
├── README.md
├── package.json              # Root commit tooling and `bun run acceptance`
├── bun.lock
├── lefthook.yml
└── commitlint.config.ts
```

## High-Level System Diagram

```mermaid
flowchart LR
    Browser["Browser<br/>React + TypeScript SPA"]
    Vite["Vite dev server<br/>:5173 frontend + /api proxy"]
    Backend["Axum backend<br/>notes-backend :3000"]
    Auth["Auth API<br/>register / login / me / logout"]
    Setup["Setup API<br/>status / admin onboarding"]
    Notes["Notes API<br/>create / list / delete<br/>permission-gated, owner-scoped"]
    Admin["Admin API<br/>permissions / roles CRUD<br/>users search and role assignment<br/>roles:manage gated"]
    Health["GET /api/health<br/>liveness, no database"]
    Ready["GET /api/ready<br/>SELECT 1"]
    Postgres[("PostgreSQL 19<br/>users, instance_setup, roles, permissions, role_permissions, user_roles, notes, login_throttle, tower_sessions.session")]

    Browser -->|"same-origin HTTP, HttpOnly cookie"| Vite
    Vite -->|"/api/* -> 127.0.0.1:3000"| Backend
    Backend --> Auth
    Backend --> Setup
    Backend --> Notes
    Backend --> Admin
    Backend --> Health
    Backend --> Ready
    Auth -->|"SQLx queries + server-side sessions"| Postgres
    Setup -->|"SQLx setup state, User and role transaction"| Postgres
    Notes -->|"SQLx permission and owner-scoped queries"| Postgres
    Admin -->|"SQLx catalogue, role CRUD, user assignment, row-locked guards"| Postgres
    Ready -->|"runtime database check"| Postgres
    Health -.->|"does not touch"| Postgres
```

In development the browser only calls the Vite origin, and Vite proxies `/api` to the backend. In production the frontend and API share one origin behind a reverse proxy. Unknown API routes return the shared `not_found` JSON error envelope.

## Domain language

**Note**: A text entry with a title and body, owned by exactly one user.
_Avoid_: memo, item, card.

**User**: A person who registers and signs in to create and manage notes.
_Avoid_: account, member.

## System shape

- Monorepo: `backend/` is one Rust package organized as `src/features/<feature>/`; `frontend/` is a React + Vite SPA.
- Axum serves JSON under `/api`; PostgreSQL 19 stores domain data and sessions. The browser calls `/api` same-origin; Vite proxies it to the backend in development.
- SQLx queries in feature code are compile-time checked. `.sqlx/` is committed, and `SQLX_OFFLINE=true` lets clean builds run without a database; regenerate with `cargo sqlx prepare` after SQL changes.
- Registration writes a User and assigns the built-in `member` role in one transaction; registration and sign-in both start a fresh opaque session in `tower_sessions.session` and rotate the session identifier. The session record expires at the earlier of the sliding idle deadline and the fixed absolute deadline; a background task deletes expired records. Unsafe `/api` methods pass through the CSRF middleware before handlers.
- Every `/api/auth/*` request is limited per client IP by an in-process fixed-window limiter. Consecutive failed sign-ins for one User persist a temporary lockout in `login_throttle` (PostgreSQL); successful sign-in clears the failure count. Per-IP limits are process-local for the single-instance MVP and key on the TCP peer address.
- `health`, `auth`, `setup`, `notes`, and `rbac` are the features; `cli` holds operator subcommands that run without the HTTP server. Flat Core RBAC tables store unlimited custom roles, a fixed permission catalogue, role grants, and User role assignments. Built-in `admin` and `member` roles are protected by database triggers; the migration backfills existing Users into `member` and registration assigns it transactionally.
- The closed permission catalogue is mirrored by `rbac::Permission` and checked against seeded rows by a test. A permission-aware extractor runs a live `EXISTS` query before body or path validation, so revocations apply on the next request; it gates Note verbs without bypassing owner-scoped SQL. `GET /api/auth/me` includes the signed-in User's sorted effective permission codes.
- `GET /api/permissions`, `GET/POST/PUT/DELETE /api/roles`, `GET /api/users?email=`, `PUT /api/users/{id}/roles`, and `DELETE /api/users/{id}` require `roles:manage`. Roles have trimmed, case-insensitively unique custom names and catalogue permission sets; built-in roles stay immutable in the API and database, and assigned roles cannot be deleted. User search matches normalized email substrings and returns current role IDs plus owner status. Role and user-role mutations lock the `instance_setup` singleton row: changes that would remove the last assignment granting `roles:manage` return `409 last_admin_required`, deleting an assigned role returns `409 role_in_use`, and removing the protected `owner_user_id`'s `roles:manage` capability or trying to delete the owner returns `409 protected_owner`. `DELETE /api/users/{id}` only rejects the owner and returns `404 not_found` for other targets; User deletion is not exposed. Role, permission, and user assignment changes emit structured logs without secrets. `notes:update` has no route yet.
- First-run setup is stored in the singleton `instance_setup` row; `completed_at is null` is the sole source of truth for whether onboarding is required. `SETUP_TOKEN` is optional configuration (16-256 non-whitespace characters when set); `/api/setup/status` reports pending and token-configured state, and `/api/setup/admin` hashes the password before locking the setup row `FOR UPDATE`, creates the admin User with the built-in `admin` role, and sets `completed_at` and `owner_user_id` atomically. The frontend fetches setup status before session loading and shows a Vietnamese onboarding screen while setup is pending.
- `notes-backend admin grant <email>` is an operator CLI that runs without the HTTP server, connects through `DATABASE_URL`, and shares the `instance_setup` row lock with onboarding to grant the built-in `admin` role without handling passwords; passwords and tokens are never logged.
- The signed-in header shows a lazy-loaded Vietnamese admin screen only when `GET /api/auth/me` includes `roles:manage`: it lists the permission catalogue and roles, creates/edits/deletes custom roles, searches Users by email, shows the protected-owner badge, and replaces User role assignments while keeping admin controls hidden from other Users; the server enforces every endpoint.
- `acceptance/` drives the real stack through Playwright on the same-origin `/api` path at 390px and 1440px, writes ignored evidence under `acceptance/artifacts/`, and exits non-zero on failure.

## Decisions

- **Auth**: local email and password with opaque server-side sessions in PostgreSQL (`axum-login`, `tower-sessions`, `tower-sessions-sqlx-store`); the SPA never holds tokens. Logout revokes only the current session. Sessions expire after 7 days idle and 30 days absolute, both configurable. OIDC, email verification, password reset, MFA, and passkeys are out of MVP scope.
- **Request security**: cookies are `HttpOnly`, `Secure` outside local HTTP, `SameSite=Lax`, `Path=/`, with no `Domain`. Unsafe methods require same-origin `Origin` or `Sec-Fetch-Site` checks plus a custom header; no cross-origin CORS is enabled.
- **Password and login**: Argon2id; passwords are 15-128 characters with a common-password blocklist and no composition or rotation rules. Sign-in failures are generic (a dummy Argon2id verification equalizes unknown emails) and throttled per IP (process-local) and per User (persisted temporary lockout); locked attempts return `429 rate_limited`.
- **Ownership**: every note belongs to one user. Every query is scoped to the signed-in user, and another user's note is reported as `404`. Permissions gate the verb and never bypass ownership.
- **RBAC**: flat Core RBAC only—no role hierarchy, constraints, wildcard permissions, or external policy engine. `roles:manage` is a normal permission grantable to any role; built-in roles are protected in the database, and role and user-role mutations lock `instance_setup` to preserve at least one `roles:manage` holder. The protected owner cannot be demoted below `roles:manage` or deleted through the API; ownership transfer is an operator CLI/SQL action only.
- **First-run setup**: one durable singleton setup state, no API reset, and no default credentials. Onboarding requires the operator-supplied `SETUP_TOKEN` in the JSON body, fails closed when it is unset, is permanently disabled after completion even if all admins disappear, and records the first admin as the protected owner.
- **API errors**: stable English `code` plus English `message`; the UI maps codes to Vietnamese copy. Permission failures use `forbidden`, distinct from `csrf_failed`, and are checked before input validation.
- **Delete UX**: deletion requires an inline two-step confirmation, with no optimistic removal.
