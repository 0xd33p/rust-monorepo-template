# Quality bar

> **Scope:** Rules that every change in this Template and in Downstream products is judged by. The goal in
> [README.md](../../README.md#-goal) is the ambition; this document makes it reviewable, measurable, and
> enforceable by both people and agents. Acceptance details live in [FEATURES.md](../FEATURES.md);
> architecture and ownership boundaries live in [ARCHITECTURE.md](../ARCHITECTURE.md).

## How to use this bar

### Before changing anything

1. Read this bar, [AGENTS.md](../../AGENTS.md), and the relevant sections of
   [ARCHITECTURE.md](../ARCHITECTURE.md) and [FEATURES.md](../FEATURES.md).
2. Name the criteria this change touches and the evidence you will produce for each (test, check,
   measured timing, screenshot, doc update). State this in the plan, issue, or PR description.
3. If a rule can be enforced by a check, linter, or test, wire the check first; do not rely on prose alone.
4. Choose the smallest vertical slice that leaves the repository green.

### While changing

- Keep the repository's default commands (`setup`, `dev`, `init`, `feature:new`, `check:fast`, `check`,
  `benchmark`, `test`, `acceptance`, `production`, `sample-product`) working and documented; a change that
  breaks a default command is not done.
- Never weaken a security default, a test, a boundary check, or a published migration to make a change pass.
- Keep template-owned and product-owned areas separate; add a contract test when a new boundary is created.
- Update the owning document in the same change; no stale statements, no new Markdown files without approval.

### End of every session

1. Run the applicable checks: `bun run check:fast` for the inner loop, `bun run check` before review,
   `bun run acceptance` for UI/flow changes, `bun run production` for production stack changes,
   `bun run sample-product` for template, migration, tooling, or product-contract changes, and
   `bun run benchmark` when onboarding or inner-loop performance changes.
2. Review every criterion this change touched against the table below; record the evidence.
3. Report in the handoff: criteria met, criteria not met with the reason, and any remaining risk or follow-up.
   An unmet criterion is stated explicitly, never silently skipped.
4. Leave the working tree clean, processes stopped, and containers/volumes you started removed.

## The criteria

| # | Criterion | Bar — what must be true | Evidence and measure | Enforced by (today) |
| --- | --- | --- | --- | --- |
| 1 | **Onboarding** | From a clean clone, a person or agent reaches a running product with the fewest possible commands: `setup` (idempotent, tool checks with exact remedies, env only when missing, health waits), `dev`, plus `adopt` and `init` for downstream products. Every refusal names the problem and changes nothing. | Command count, wall-clock `setup` and `setup + dev` on a named machine/date (cold vs warm), second-run idempotence, refusal cases; `bun run benchmark` records the baseline below. | `scripts/` tests (`command-specs`, `tools`, `adopt/`, `init/`, `benchmark/`); CI `sample-product` |
| 2 | **Inner loop** | Editing code or a checked SQL query gives fast, deterministic feedback without manual steps: frontend unit tests and typecheck, backend product tests, live-database SQLx compilation by default, `check:fast` as one command. | Warm `check:fast` wall-clock, frontend unit test duration, first-feedback after editing a checked query; target: recorded baseline below, no regression. | `frontend` scripts; `scripts/check/`; `scripts/benchmark/` tests; `SQLX_OFFLINE=false` example |
| 3 | **Feature velocity** | A complete product slice is one command (`feature:new`) across the five product-owned touch points, compiles and passes product and root checks immediately, and the README shows a first-feature walkthrough with minimal contract examples. | One-command generation; generated slice passes backend product tests, frontend lint/typecheck/test/build, root tests; time from scaffold to a passing slice. | `scripts/feature/` tests; Product feature scaffold acceptance row in `FEATURES.md` |
| 4 | **Safe by default** | Auth, sessions, CSRF, password hashing, rate limiting, lockout, verification/reset, first-run admin, RBAC guards, secret-free logs, and dependency audit stay on by default. New inputs validate; new endpoints authorize; new config documents its safe default. | Security acceptance rows in `FEATURES.md`, backend security tests, browser acceptance, `cargo audit` and `bun audit` for root and frontend lockfiles; independent review before any "most secure" claim. | Hard gate: backend tests, acceptance, audit workflow |
| 5 | **Testing and quality gates** | Every test can fail; behaviour is proven at the real layer (PostgreSQL, browser at 390 and 1440, contract tests); `bun run check` matches CI; `sample-product` proves fresh and previous-release upgrade. | Green `bun run check`, CI workflows including browser acceptance and production smoke in CI with failure artifacts, `sample-product` fresh + upgrade, acceptance scenarios; no skipped or flaky tests left unexplained. | CI workflows (backend, frontend, acceptance, production, sample-product, dependency audit); `scripts/check/`; `acceptance/`; `bun run test` |
| 6 | **Architecture and ownership** | Feature-based boundaries, domain separate from infrastructure, explicit template/product ownership, append-only published migrations, import/boundary contracts, decisions recorded in `ARCHITECTURE.md` or ADRs, files small and named by responsibility. | Contract tests, diff scope, migration diff, ADR/doc update in the same change. | Import contract; `sample-product` boundary; review |
| 7 | **Operations** | Migrations on startup; health and readiness; structured logs without secrets; optional metrics; monitoring dashboard and alerts; graceful shutdown; background cleanup; SQLx offline cache proven fresh. | Operations and monitoring acceptance rows; `SQLX_OFFLINE=true` clean build; `db:check`; readiness/health checks in E2E. | Backend tests, `sample-product`, CI backend workflow |
| 8 | **Deployment and configuration** | Reproducible production artifacts (non-root image, production compose with TLS/reverse proxy, migration step, secrets and environment documentation) and parity between local and CI configuration. | Rendered/started production stack smoke test in CI; published GHCR images from `main` and `v*.*.*` tags; documented environment table and first-time repository/package settings. | **Enforced** — images, production Compose stack, Caddy TLS/external-proxy modes, Coolify guide, `bun run production` smoke (`scripts/production/` tests), and `.github/workflows/production.yml` (build and smoke on pull requests, `main`, and tags; GHCR publish on `main` and tag pushes only) |
| 9 | **UI, UX, accessibility** | Screens use the single shadcn/Tailwind design system, work at 390px and 1440px, cover loading/empty/error/stale states, keep Vietnamese copy correct, and meet accessibility basics (labels, roles, focus, keyboard). | Browser acceptance evidence, screenshots at phone and desktop widths, a11y review in UI acceptance rows. | Browser acceptance; `FEATURES.md` UI rows |
| 10 | **Docs and learnability** | Docs describe the present: quick start, first feature, architecture, checks, and ownership are accurate; commands in docs exist; no stale manual procedures; one owner per fact with links instead of duplication. | PR includes the owning doc update; docs commands verified during the change; stale statements removed in the same change. | Review; docs tests where practical |
| 11 | **Agent and human legibility** | Everything an agent needs is in the repository (AGENTS.md, ARCHITECTURE.md, this bar, tests); default commands are single, deterministic, and non-interactive; contracts are explicit and checkable; diffs stay small and reviewable; decisions live in the repo, not in chat. | A fresh agent can change the product area using repository memory only; required checks are one command; every new rule has a check or a named review step. | AGENTS.md; script tests; contract tests; PR review |
| 12 | **Evidence and sustainability** | Apache-2.0 license, tagged releases, dependency updates and audit, current CI, recorded benchmarks, and external adoption evidence. Peer comparison uses this same bar. | Release notes, license metadata, benchmark entries with machine/date (first baseline below), issue response and external usage. | Release procedure; Renovate; audit workflow; `bun run benchmark` |

## Scoring (for peer comparison and retrospectives)

Score each criterion 0–4 with cited evidence:

- **0** — absent.
- **1** — documented intent only.
- **2** — implemented, manual or partial verification.
- **3** — one command, covered by tests or CI.
- **4** — one command, tested in CI, measured, and independently proven (external use or review).

**Hard gates** (a score cannot compensate for failing one):

- Default security controls and existing security tests stay intact.
- `bun run check` and CI pass on the change.
- Template/product boundaries and published migrations are preserved.

"World's best" is a direction, not a self-awarded title: record the measured evidence, compare against
active peers on the same criteria and machine, and state clearly what remains unproven.

## Recorded baseline

First onboarding and inner-loop baseline measured with `bun run benchmark` from the repository root on
the commit that introduced the benchmark, after `bun run setup`, with ports 3000 and 5173 free and the
development PostgreSQL and Mailpit Compose stack running. The working tree was clean.

| Field | Value |
| --- | --- |
| Recorded (UTC) | 2026-12-30T18:47:45Z |
| Machine | linux 7.0.0-43-generic x64, Intel(R) Core(TM) i5-10400F CPU @ 2.90GHz, 12 cores, 15.5 GiB RAM |
| Tool versions | bun 1.4.5, rustc 1.100.1, Docker 29.10.0 |
| Conditions | warm machine caches: Bun install cache, Cargo registry, and local Docker images (`postgres:19`, `axllent/mailpit:v1.35`); fresh temporary copy of HEAD (`git archive`) with no `node_modules` or `backend/target`; fresh PostgreSQL volume; temporary Compose project on allocated free ports; `bun run db:migrate` before `bun run dev` because `SQLX_OFFLINE=false` compiles checked queries against the live migrated database |
| Inner loop (warm) | `bun run check:fast` total 4.39s (warm-up 5.01s); backend format 362ms, backend product tests 3.51s, frontend lint 105ms, frontend typecheck 363ms, frontend unit tests 14ms |
| Onboarding (temporary copy) | setup 6.26s, migrate 141ms, dev readiness (`/api/health` and frontend) 39.01s; setup to running product 45.41s |

The run cleans up its temporary copy, Compose containers, volumes, networks, processes, and ports. Cold
caches (first Bun/Cargo/Docker downloads or a cold build cache) are not measured by this baseline and
will be slower; compare later runs only on the same machine and machine-cache state.

## Current gaps (honest baseline)

Tracked gaps to close before making broad claims:

- Explicit coverage thresholds (criterion 5).
- Repeated onboarding and inner-loop benchmark comparisons after changes; the first baseline is
  recorded above (criteria 1 and 2).
- Docs site / OpenAPI reference (criterion 10).
- Auth breadth beyond local email/password (MFA, OIDC, passkeys) and no background job framework yet.
- External adoption, contributors, and independent review (criterion 12).
- Manual repository settings outside the repository: branch-protection required checks and GHCR package visibility/linking (the Production CI workflow requests `packages: write` and publishes on `main` and `v*.*.*` tags).
