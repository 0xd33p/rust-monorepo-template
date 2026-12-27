# AGENTS.md

## General rules

- English is the primary language in all code.
- Respond to the user in their language.
- Before editing a file, understand its format/pattern to keep content consistent.
- When you see a diff of a `.md` file in another language, rewrite it in English.
- Commit messages must follow `<icon> <action> <result> <related>` in sentence case (capitalize only the first word after the icon; keep proper nouns as-is) with an icon from `commitlint.config.ts` and at most 60 characters.
- Never bypass git hooks with `--no-verify` or `LEFTHOOK=0`; fix the reported lint error instead.

## Workspace layout

- Cargo workspace (resolver 3, edition 2024, MSRV 1.85) with members auto-globbed from `crates/*`. A new crate must live at `crates/<name>` or root `members` must be updated.
- `crates/core` is package `template-core` (library); `crates/cli` is package `template-cli` (binary). Directory names and package names differ — use package names with `-p`.
- Dependency direction is `template-cli -> template-core`. Keep reusable, testable logic in `template-core`; keep argument parsing, printing, and process exits in `template-cli`.
- Define shared dependencies in root `[workspace.dependencies]` and consume them with `<dep>.workspace = true`. Add new crates with `version.workspace = true`, `edition.workspace = true`, and `[lints] workspace = true` so workspace lints (including `unsafe_code = "forbid"` and `clippy::all = deny`) apply.
- There are currently no third-party dependencies. Commit `Cargo.lock`; do not add it to `.gitignore`.

## Commands

Run from the repository root:

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo test --workspace --all-features
cargo test -p template-core greets_by_name
cargo test -p template-cli --test cli
cargo run -p template-cli -- Ferris
```

- Run the first three in that order; `.github/workflows/ci.yml` enforces the same sequence.
- To apply formatting, use `cargo fmt --all` (without `--check`).
- `rust-toolchain.toml` pins stable with `clippy` and `rustfmt`; rustup auto-installs missing components. Do not bypass the toolchain file.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues and are managed with `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels are configured: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout: root `architecture.md` holds the current system shape and domain language; `docs/adr/` holds qualifying decisions when needed. Keep `architecture.md` lean. See `docs/agents/domain.md`.
