# Architecture

> **Keep this file lean.** Record only what is important, durable, and non-obvious enough to change how someone understands or changes the system. This is a living map, not a changelog or a specification: write the fewest words that carry the decision, merge or rewrite entries as the system changes, and delete anything that is no longer true. Feature behaviour belongs in issues and specs; hard-to-reverse trade-offs and rejected alternatives belong in `docs/adr/`. When in doubt, leave it out.

## Project Structure

```text
.
├── backend/                  # Rust/Axum API package (notes-backend)
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── .env.example
│   ├── migrations/           # SQLx migrations applied on startup
│   ├── src/
│   │   ├── main.rs           # Process startup, server, graceful shutdown
│   │   ├── lib.rs
│   │   ├── app.rs            # Router composition and request tracing
│   │   ├── config.rs         # Environment configuration
│   │   ├── db.rs             # PostgreSQL pool and migrations
│   │   ├── error.rs          # Shared JSON error envelope
│   │   ├── state.rs          # Shared application state
│   │   ├── shutdown.rs       # Ctrl+C and SIGTERM handling
│   │   ├── background.rs     # Background task lifecycle
│   │   └── features/
│   │       ├── mod.rs
│   │       └── health/       # GET /api/health and GET /api/ready
│   └── tests/
│       ├── api.rs            # HTTP-seam endpoint tests
│       ├── background.rs
│       └── logging.rs
├── frontend/                 # React + TypeScript SPA (Vite, Oxlint)
│   ├── src/
│   │   ├── main.tsx          # Bootstrap and initial status fetch
│   │   ├── App.tsx           # Vietnamese status shell
│   │   ├── api/status.ts     # Health and readiness client
│   │   ├── App.css
│   │   └── index.css
│   ├── public/favicon.svg
│   ├── index.html
│   ├── vite.config.ts        # /api proxy to 127.0.0.1:3000
│   ├── package.json
│   └── tsconfig*.json
├── compose.yaml              # PostgreSQL 19 development service
├── docs/agents/              # Issue-tracker, triage, and domain workflow docs
├── .github/workflows/        # Backend, frontend, and commitlint CI
├── AGENTS.md
├── architecture.md
├── README.md
├── package.json              # Root commit tooling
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
    Health["GET /api/health<br/>liveness, no database"]
    Ready["GET /api/ready<br/>SELECT 1"]
    Postgres[("PostgreSQL 19<br/>compose service")]

    Browser -->|"same-origin HTTP"| Vite
    Vite -->|"/api/* -> 127.0.0.1:3000"| Backend
    Backend --> Health
    Backend --> Ready
    Ready -->|"runtime database check"| Postgres
    Health -.->|"does not touch"| Postgres
```

In development the browser only calls the Vite origin, and Vite proxies `/api` to the backend. In production the frontend and API share one origin behind a reverse proxy. Unknown API routes return the shared `not_found` JSON error envelope.

## Domain language

**Note**: A text entry with a title and body, owned by exactly one user.
_Avoid_: memo, item, card.

**User**: A person with an account who signs in to create and manage notes.
_Avoid_: account, member.

## System shape

- Monorepo: `backend/` is one Rust package organized as `src/features/<feature>/`; `frontend/` is a React + Vite SPA.
- Axum serves JSON under `/api`; PostgreSQL 19 stores domain data and sessions. The browser calls `/api` same-origin; Vite proxies it to the backend in development.
- SQLx queries in feature code are compile-time checked. `.sqlx/` is committed, and `SQLX_OFFLINE=true` lets clean builds run without a database; regenerate with `cargo sqlx prepare` after SQL changes.
- `notes` is the disposable end-to-end sample feature; the MVP keeps `health` and `auth` when it is removed.

## Decisions

- **Auth**: local email and password with opaque server-side sessions in PostgreSQL (`axum-login`, `tower-sessions`, `tower-sessions-sqlx-store`); the SPA never holds tokens. Sessions last 7 days idle and 30 days absolute, may be concurrent, and logout revokes only the current session. OIDC, email verification, password reset, MFA, and passkeys are out of MVP scope.
- **Request security**: cookies are `HttpOnly`, `Secure` outside local HTTP, `SameSite=Lax`, `Path=/`, with no `Domain`. Unsafe methods require same-origin `Origin` or `Sec-Fetch-Site` checks plus a custom header; no cross-origin CORS is enabled.
- **Password and login**: Argon2id; passwords are 15-128 characters with a common-password blocklist and no composition or rotation rules. Login failures are generic and rate-limited per IP and per user.
- **Ownership**: every note belongs to one user. Every query is scoped to the signed-in user, and another user's note is reported as `404`.
- **API errors**: stable English `code` plus English `message`; the UI maps codes to Vietnamese copy.
- **Delete UX**: deletion requires an inline two-step confirmation, with no optimistic removal.
