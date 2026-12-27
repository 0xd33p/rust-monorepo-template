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
- `compose.yaml` runs PostgreSQL 19 for development with a health check, loopback-only port, and named volume.
- `backend/.env.example` is committed; `backend/.env` is local and ignored. Backend configuration comes from environment variables.
- Root `package.json`, `bun.lock`, `lefthook.yml`, and `commitlint.config.ts` hold commit-message tooling.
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

Run the first three in that order; `.github/workflows/ci.yml` enforces the same sequence against a PostgreSQL 19 service.

Frontend, from `frontend/`:

```sh
bun install
bun run lint
bun run build
bun run dev
```

To apply Rust formatting, use `cargo fmt --all` without `--check`. Do not bypass `rust-toolchain.toml`.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues and are managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels are configured: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `architecture.md` holds the current system shape and domain language; `docs/adr/` holds qualifying decisions when needed. Keep `architecture.md` lean. See `docs/agents/domain.md`.
