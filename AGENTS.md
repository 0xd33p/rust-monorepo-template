# AGENTS.md

## Goal

Product developers focus only on product features, while the template owns infrastructure, security, monitoring, testing, CI, and operations. Build the world's best product template: the fastest and safest onboarding and development loop, with production-grade defaults out of the box. See [README.md](README.md#-goal) for the full statement.

## Quality bar

Every change is judged against [docs/agents/quality-bar.md](docs/agents/quality-bar.md), which defines the criteria, evidence, 0–4 scoring, hard gates, and current gaps for the goal.

- **Before coding:** read the quality bar and name the criteria and evidence for the change; wire a check first when a rule can be enforced.
- **While coding:** keep default commands working, never weaken security defaults, tests, boundaries, or published migrations, and keep template-owned and product-owned areas separate.
- **End of session:** run the applicable checks, review touched criteria with evidence, state unmet criteria explicitly, and leave the working tree clean with started processes and containers stopped.

## General rules

- English is the primary language in all code.
- Respond to the user in their language.
- Before editing a file, understand its format/pattern to keep content consistent.
- When writing code, name the same concept consistently across every slice and layer (domain, API, UI, tests) using the domain language in `docs/ARCHITECTURE.md`.
- When you see a diff of a `.md` file in another language, rewrite it in English.
- Commit messages must follow `<icon> <action> <result> <related>` in sentence case (capitalize only the first word after the icon; keep proper nouns as-is) with an icon from `commitlint.config.ts` and at most 60 characters.
- Never bypass git hooks with `--no-verify` or `LEFTHOOK=0`; fix the reported lint error instead.
- End every working session with the Quality bar's end-of-session review and a brief overall progress report when next steps remain: completed work, verification, and remaining tickets or next move.

## Repository layout

- `backend/` is a single Rust package (`app-backend`), edition 2024, minimum Rust 1.94, with `Cargo.lock` committed. Template features live under `backend/src/features/<feature>/`; product-owned routes, permissions, database operation names, the sample Notes feature, and its tests live under `backend/src/product/` and `backend/tests/product/`; shared modules cover the app router, configuration, database, errors, state, background tasks, and shutdown.
- `frontend/` is a React + TypeScript Vite app with Oxlint configuration. Pure-logic unit tests are colocated as `*.test.ts` beside the modules they test and run with `bun run test` (`bun test src`). The product-owned frontend module lives under `frontend/src/product/` with public branding assets under `frontend/public/` and registers product routes with required navigation labels, home path, product name, page title, logo, auth copy, and permission labels; shared auth, setup, signed-in layout, admin, and monitoring code stays template-owned. Styling is Tailwind CSS v4 with CLI-installed shadcn/ui Base UI components (Nova preset, neutral CSS variables, Geist font, Lucide icons) and the shadcn Chart primitive (Recharts) under `frontend/src/components/`, with the shared signed-in shell adapted from `sidebar-08` under `frontend/src/layout/`, following the design-system boundary in `docs/ARCHITECTURE.md` and the frontend import contract under `acceptance/frontend-imports/`; every screen, including monitoring, uses shadcn primitives and Tailwind with `frontend/src/index.css` as the single stylesheet, and screen coverage is tracked in `docs/FEATURES.md`. The Vite dev server proxies `/api` to the backend at `http://127.0.0.1:3000`.
- `acceptance/` is the Playwright browser acceptance driver against the real PostgreSQL, backend, and Vite stack. Template journeys live at its root and product-owned journeys/config live under `acceptance/product/`; `acceptance/frontend-imports/` holds the static frontend template and shadcn import contract tests; `bun run acceptance` starts the stack it needs, writes ignored evidence under `acceptance/artifacts/`, and exits non-zero on failure. `acceptance/sample-product/` copies the repo to a temp directory, applies the shared forward-only Notes removal and generic product generator from `scripts/product/`, and runs product checks after verifying only product-owned files, new migrations, and regenerated SQLx cache changed; it also creates a sample product from the previous release tag, merges the candidate with a merge commit, upgrades its existing database, and runs the upgraded checks.
- `scripts/` is the template-owned root tooling area with Bun TypeScript entry points (`setup.ts`, `dev.ts`, `adopt.ts`, `init.ts`, `feature.ts`, `check.ts`, `benchmark.ts`, `production.ts`, `db.ts`), shared helpers for repo paths, tool detection, environment guards, ports, SQLx commands, and child processes, the shared product generator and Notes-removal modules under `scripts/product/`, the `bun run adopt` argument, remote, release-tag, and orchestration modules under `scripts/adopt/`, the `bun run init` flag, guard, report, and orchestration modules under `scripts/init/`, the `bun run feature:new` flag, command, and report modules under `scripts/feature/`, the `bun run check:fast`/`bun run check` step plan and runner under `scripts/check/`, the `bun run benchmark` option, measurement, metadata, formatting, port, Docker-project, readiness, and cleanup modules under `scripts/benchmark/`, the `bun run production` smoke entry point with setup, Docker, checks, and mode modules under `scripts/production/`, and colocated `*.test.ts` tests run by root `bun run test`; runtime tooling uses Bun and Node built-ins, and the optional Playwright Chromium check uses the root `playwright` dev dependency.
- `compose.yaml` runs PostgreSQL 19 and Mailpit for development with health checks, loopback-only ports, and a named PostgreSQL volume.
- Production deployment artifacts live beside the development stack: `backend/Dockerfile`, `frontend/Dockerfile`, `frontend/Caddyfile`, `compose.production.yaml`, `compose.production.standalone.yaml`, and `.env.production.example`. Standalone mode publishes 80/443 and terminates TLS with Caddy; external-proxy mode serves HTTP-only on internal port 8080 for Coolify/Traefik. Required secrets stay in gitignored `.env.production`. `.github/workflows/production.yml` builds and smoke-tests the images on pull requests and pushes to `main` and `v*.*.*` tags, and publishes them to GHCR on `main` and tag pushes only; see [Production deployment](docs/ARCHITECTURE.md#production-deployment).
- `backend/.env.example` is committed; `backend/.env` is local and ignored. Backend configuration comes from environment variables; `bun run setup` copies the example only when `backend/.env` is missing. The example sets `SQLX_OFFLINE=false` so local development compiles checked SQLx queries against the live development database; CI workflows, browser acceptance, and sample-product builds set `SQLX_OFFLINE=true` to build from the committed cache.
- Root `package.json` pins Bun through `packageManager`, exposes `setup`, `dev`, `adopt`, `init`, `feature:new`, `check:fast`, `check`, `benchmark`, `db:migrate`, `db:prepare`, `db:check`, `acceptance`, `production`, `sample-product`, and `test`, and with `bun.lock`, `lefthook.yml`, and `commitlint.config.ts` holds commit-message tooling and Playwright.
- **Ownership:** this repository is the Template. In a Downstream product, change only product-owned areas (`backend/src/product/`, `backend/tests/product/`, `frontend/src/product/`, `frontend/public/`, `acceptance/product/`, and new append-only `backend/migrations/` files); template code, published migrations, `backend/.sqlx/`, template tests, CI, tooling, configuration, and docs are template-owned. Fix shared defects here first. See [Downstream products](docs/ARCHITECTURE.md#downstream-products).
- Shared Rust lints apply to the backend package: `unsafe_code = "forbid"` and `clippy::all = deny`.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — system architecture, API contract, operations, security, and domain language.
- [docs/FEATURES.md](docs/FEATURES.md) — feature-by-feature acceptance checklist.
- [docs/agents/quality-bar.md](docs/agents/quality-bar.md) — quality criteria, evidence, scoring, hard gates, and current gaps.

### Documentation maintenance

Draft rules to keep documentation scoped, readable, and free of duplication:

- **No new Markdown files unless requested.** Do not create a new `.md` file on your own. If content seems to need its own file, propose the file and its scope to the user first.
- **One document, one scope.** Write only what the document owns; route everything else to the owning document.
- **Link, do not duplicate.** A fact has one owner; link to it instead of copying it. Update the owner when the fact changes and remove stale statements in the same change.
- **Keep it short and scannable.** Lead with purpose and scope, prefer tables, bullets, and short paragraphs, and avoid changelogs, implementation dumps, and repetition.
- **Keep the reading surface small.** Add only what helps the reader understand or act; delete anything that no longer does.

| Document | Owns |
| --- | --- |
| `README.md` | Project front door: value, feature highlights, quick start, configuration, checks, doc links |
| `docs/ARCHITECTURE.md` | System architecture, API contract, operations, security, domain language, and durable decisions |
| `docs/FEATURES.md` | Feature-by-feature acceptance checklist and current status |
| `docs/agents/*.md` | Agent workflow docs: issue tracker, triage labels, domain docs, and the quality bar |
| `AGENTS.md` | Agent working rules, commands, and documentation routing |

## Commands

Setup and start the local stack, from the repository root:

```sh
bun run setup
bun run dev
```

`bun run setup` checks required tools (pinned Bun, Rust toolchain with `clippy` and `rustfmt`, Docker Compose), reports optional tools (`sqlx-cli`, Playwright Chromium, `cargo-watch`), installs root and frontend dependencies, creates `backend/.env` from `backend/.env.example` only when missing, and starts PostgreSQL and Mailpit with health waiting. `bun run dev` starts Compose, the backend (`cargo watch -x run` when available, otherwise `cargo run`), and the Vite dev server, waits for `/api/health`, prefixes logs, and stops the app processes on exit while leaving Compose running. Stop Compose with `docker compose down`.

Downstream product adoption, from a clean Template clone after creating an empty product repository (no PostgreSQL required; reads release tags from the Template `origin`):

```sh
bun run adopt <product-repository-url>
```

`bun run adopt` validates a non-empty product URL different from the Template origin, a clean worktree, an `origin` remote pointing to the Template (normalized across http/https/ssh and `.git` forms; `ADOPT_TEMPLATE_URL` overrides the expected Template origin for mirrors and tests), no existing `template` remote, and a reachable `vX.Y.Z` release tag before changing any Git state. On success it renames `origin` to fetch-only `template` with push URL `DISABLED`, adds the product repository as `origin`, creates `main` at the latest semantic-version release tag, pushes it, and prints the next steps (`bun run setup`, `bun run init`, `bun run dev`). See [Create a product](docs/ARCHITECTURE.md#create-a-product).

Product initialization, from the repository root after `bun run setup` (requires a clean worktree, the Notes sample, `sqlx-cli`, and reachable PostgreSQL):

```sh
bun run init
bun run init --name "Công ty Hòa Bình" --route /invoices --label "Hóa đơn"
```

`bun run init` refuses a dirty worktree, an already initialized product, missing `sqlx-cli`, invalid flags or reserved routes, or missing/invalid/unreachable `DATABASE_URL` before changing files and verifies a clean offline build after clearing the app crate's compiled output. It applies the shared forward-only Notes removal plus a timestamped `starter:read` migration and starter feature, writes Vietnamese defaults and auth copy with the existing `/logo-square-light.svg`, replaces product-owned backend, frontend, test, and acceptance files, regenerates `backend/.sqlx/` against the migrated database with `SQLX_OFFLINE=false`, verifies a `SQLX_OFFLINE=true` build, reports the product-owned and new files changed, and leaves them uncommitted for review. See [Downstream products](docs/ARCHITECTURE.md#downstream-products) and [Removing the Notes sample](docs/ARCHITECTURE.md#removing-the-notes-sample).

Product feature scaffold, from the repository root (works on the clean template checkout and an initialized product):

```sh
bun run feature:new invoices
bun run feature:new invoices --label "Hóa đơn"
```

`bun run feature:new <slug> [--label <label>]` validates a lowercase slug, derives the route `/<slug>` with underscores replaced by hyphens, permission `<slug>:read`, and slug-based default labels (permission labels use the Vietnamese `Xem` prefix), rejects invalid, reserved, or duplicate permission/route/module/frontend-page/database-operation/acceptance-config slugs before changing any file, and prints the changed files and next steps. It reuses the shared product generator to add the backend permission-guarded route module with a runtime query and monitoring database operation, the newer UTC timestamped migration granting `admin` and `member`, the backend product test wired into the product test target, the frontend page with its route and permission label, and the acceptance product config entries while preserving existing routes, labels, auth copy, and features. It changes only product-owned areas and one new append-only migration, leaves `backend/.sqlx/` unchanged, and leaves the changes uncommitted for review. See [Your first feature](README.md#-your-first-feature).

SQLx helper commands, from the repository root (require `sqlx-cli`, `backend/.env`, and PostgreSQL running):

```sh
bun run db:migrate
bun run db:prepare
bun run db:check
```

`bun run db:migrate` applies `backend/migrations/` using `DATABASE_URL` from the environment or `backend/.env`; `bun run db:prepare` migrates then regenerates `backend/.sqlx/`; `bun run db:check` verifies the committed cache. See [SQLx offline cache](docs/ARCHITECTURE.md#sqlx-offline-cache) for cache rules, failure behavior, and when `sqlx-cli` is required.

Root check commands, from the repository root (after `bun run setup`; backend steps need PostgreSQL and `backend/.env`, and `bun run check` also needs `sqlx-cli` and a reachable database):

```sh
bun run check:fast
bun run check
```

`bun run check:fast` runs the fast inner loop; `bun run check` runs the full pre-merge checks (see [Checks](docs/ARCHITECTURE.md#checks)). Both run steps sequentially, stop at the first failure, and name the failing step and command. Browser acceptance, the production smoke, and the sample product check remain explicit commands outside `bun run check`: `bun run acceptance`, `bun run production`, and `bun run sample-product`.

Onboarding and inner-loop benchmark, from the repository root after `bun run setup` (ports 3000 and 5173 free, Docker available, and `sqlx-cli` installed for the onboarding migration phase):

```sh
bun run benchmark
bun run benchmark --only inner-loop
bun run benchmark --only onboarding
```

`bun run benchmark` measures warm `bun run check:fast` total and per-step durations (including frontend unit tests) and onboarding wall-clock on a temporary `git archive` copy of HEAD (setup, `bun run db:migrate`, and `bun run dev` readiness at `/api/health` and the frontend), prints machine/date metadata and cold/warm conditions, remaps the temporary Compose project to allocated free ports, refuses busy ports or existing Compose project resources without touching other projects, and cleans up temporary copies, containers, volumes, networks, processes, and ports even on failure. The first baseline is recorded in [docs/agents/quality-bar.md](docs/agents/quality-bar.md#recorded-baseline); see [Measuring performance](docs/ARCHITECTURE.md#measuring-performance).

Backend, from `backend/` (after `bun run setup` has prepared PostgreSQL and `backend/.env`):

```sh
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
cargo run
```

Run the first three in that order; `.github/workflows/backend.yml` enforces the same sequence against a PostgreSQL 19 service.

Frontend, from `frontend/` (dependencies are installed by `bun run setup`):

```sh
bun run lint
bun run typecheck
bun run test
bun run build
```

Browser acceptance, root harness checks, production smoke, and sample product check, from the repository root (after `bun run setup` and `bunx playwright install chromium`):

```sh
bun run test
bun run acceptance
bun run production
bun run sample-product
```

`bun run test` runs the root harness tests under `acceptance/` and tooling tests under `scripts/`, including the frontend import ownership contract, `bun run check:fast`/`bun run check` step-order, failure, and environment tests plus `bun run benchmark` option, measurement, metadata, formatting, readiness, port, Docker-project, and cleanup tests plus `bun run adopt` success and refusal tests against real temporary Git repositories and local bare remotes plus `bun run init` flag, refusal, generated-contract, and change-scope tests plus `bun run feature:new` flag, refusal, duplicate, generated-slice, and change-scope tests. `bun run production` builds and smoke-tests both production modes on isolated ports and unused subnets with generated throwaway secrets (requires Docker and Playwright Chromium), verifies TLS, headers/CSP, SPA/API, migrations, non-root, browser SPA rendering, and trusted-proxy throttling, and cleans up everything it starts; `.github/workflows/production.yml` runs it on pull requests, `main`, and `v*.*.*` tags and publishes the smoke-tested images to GHCR on `main` and tag pushes only. See [Production deployment](docs/ARCHITECTURE.md#production-deployment).

To apply Rust formatting, use `cargo fmt --all` without `--check`. Do not bypass `rust-toolchain.toml`.

## GitHub workflow

- Work on a branch and open a pull request to `main`.
- Run the relevant checks before pushing; PRs must pass `CI` and `Commitlint`.
- Merge with rebase so every commit keeps a compliant commitlint header. Never squash or create a merge commit with a non-compliant message, and never rewrite baseline `b64f28c`.
- Exception for Downstream products: merge a tagged Template release with a merge commit and its default `Merge tag '...' into ...` message, which commitlint ignores locally and in CI. Never rebase or squash a Template update, and keep all other work rebased.
- Reference `Closes #<n>` in the PR body; after merge, comment the result and verify or close the issue as described in `docs/agents/issue-tracker.md`.

## Local cleanup

- When you finish local work, stop anything you started: dev servers, databases, containers, watchers, and background processes. Leave shared or externally managed services alone, and confirm nothing you started is still running.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues and are managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels are configured: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: `docs/ARCHITECTURE.md` holds the current system shape and domain language; `docs/adr/` holds qualifying decisions when needed. Keep `docs/ARCHITECTURE.md` lean. See `docs/agents/domain.md`.
