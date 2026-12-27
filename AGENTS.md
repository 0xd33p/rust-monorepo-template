# AGENTS.md

## General rules

- English is the primary language in all code.
- Respond to the user in their language.
- Before editing a file, understand its format/pattern to keep content consistent.
- When you see a diff of a `.md` file in another language, rewrite it in English.
- Commit messages must follow `<icon> <action> <result> <related>` in sentence case (capitalize only the first word after the icon; keep proper nouns as-is) with an icon from `commitlint.config.ts` and at most 60 characters.
- Never bypass git hooks with `--no-verify` or `LEFTHOOK=0`; fix the reported lint error instead.

## Repository layout

- `backend/` is a single Rust package (`notes-backend`), edition 2024, minimum Rust 1.94, with `Cargo.lock` committed. Features live under `backend/src/features/<feature>/`; shared modules cover the app router, configuration, database, errors, state, background tasks, and shutdown.
- `frontend/` is a React + TypeScript Vite app with Oxlint configuration. Styling is plain CSS. The Vite dev server proxies `/api` to the backend at `http://127.0.0.1:3000`.
- `acceptance/` is the Playwright browser acceptance driver against the real PostgreSQL, backend, and Vite stack. `bun run acceptance` starts the stack it needs, writes ignored evidence under `acceptance/artifacts/`, and exits non-zero on failure. `bun run test` runs the driver's process-cleanup regression test.
- `compose.yaml` runs PostgreSQL 19 for development with a health check, loopback-only port, and named volume.
- `backend/.env.example` is committed; `backend/.env` is local and ignored. Backend configuration comes from environment variables.
- Root `package.json`, `bun.lock`, `lefthook.yml`, and `commitlint.config.ts` hold commit-message tooling, the acceptance driver command, and Playwright.
- Shared Rust lints apply to the backend package: `unsafe_code = "forbid"` and `clippy::all = deny`.

## Commands

Start PostgreSQL from the repository root:

```sh
docker compose up -d
```

Backend, from `backend/` (with PostgreSQL running and `backend/.env` created from `.env.example`):

```sh
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
cargo run
```

Run the first three in that order; `.github/workflows/backend.yml` enforces the same sequence against a PostgreSQL 19 service.

Frontend, from `frontend/`:

```sh
bun install
bun run lint
bun run build
bun run dev
```

Browser acceptance and root harness checks, from the repository root (after root and frontend `bun install` and `bunx playwright install chromium`):

```sh
bun run test
bun run acceptance
```

To apply Rust formatting, use `cargo fmt --all` without `--check`. Do not bypass `rust-toolchain.toml`.

## GitHub workflow

- Work on a branch and open a pull request to `main`.
- Run the relevant checks before pushing; PRs must pass `CI` and `Commitlint`.
- Merge with rebase so every commit keeps a compliant commitlint header. Never squash or create a merge commit with a non-compliant message, and never rewrite baseline `b64f28c`.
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
