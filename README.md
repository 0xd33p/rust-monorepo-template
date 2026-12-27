# rust-monorepo-template

Minimal Cargo workspace starter with a library crate, a CLI crate, shared lints, and CI.

## Layout

- `crates/core` — `template-core`, reusable library logic.
- `crates/cli` — `template-cli`, binary entrypoint depending on `template-core`.
- `Cargo.toml` — workspace members, metadata, dependencies, and lints.

Workspace members are discovered from `crates/*`.

## Requirements

Rust stable (see `rust-toolchain.toml`; edition 2024 requires Rust 1.85+). rustup installs the pinned toolchain and the `clippy` / `rustfmt` components automatically.

## Commands

```sh
cargo run -p template-cli -- Ferris
cargo test --workspace
cargo clippy --workspace --all-targets --all-features -- -D warnings
cargo fmt --all -- --check
```

CI runs the last three checks in that order.

## Adding a crate

1. Create `crates/<name>/Cargo.toml` with `version.workspace = true`, `edition.workspace = true`, and `[lints] workspace = true`.
2. Reuse shared dependencies from `[workspace.dependencies]` via `<dep>.workspace = true`.
3. Run the command sequence above.
