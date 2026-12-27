# Domain Docs

How the engineering skills consume and update this repo's domain documentation.

## Before exploring, read these

- **`docs/ARCHITECTURE.md`**: the current system shape, durable decisions, and the domain language (canonical terms and the words to avoid).
- **`docs/adr/`**: read ADRs that touch the area you're about to work in.

Do not create a separate `GLOSSARY.md`. Resolved domain terms belong in the `Domain language` section of `docs/ARCHITECTURE.md`. If `docs/adr/` does not exist, proceed silently; create it only when an ADR is actually needed.

## File structure

Single-context repo:

```
/
├── docs/
│   ├── ARCHITECTURE.md
│   ├── FEATURES.md
│   └── adr/                  ← only when a decision qualifies for an ADR
├── acceptance/
├── backend/
└── frontend/
```

## `docs/ARCHITECTURE.md` stays lean

Apply the note at the top of the file. Record only what is important, durable, and non-obvious enough to change how someone understands or changes the system. Update, merge, or delete entries as facts change; never grow it into a changelog, scratch pad, or specification. Feature behaviour belongs in issues and specs. If a fact does not change how someone understands or changes the system, leave it out.

- **Domain language**: when a term is resolved, add it here immediately. One or two sentences; define what the term is; list synonyms to avoid; no implementation details.
- **System shape**: the few structural facts that are hard to infer from a quick look at the code.
- **Decisions**: durable decisions that are not worth a separate ADR. An ADR is warranted only when a decision is hard to reverse, surprising without context, and the result of a real trade-off.

## Use the domain language

When output names a domain concept (an issue title, a spec, a test name, an API field), use the term defined in `docs/ARCHITECTURE.md`. Do not drift to synonyms the glossary explicitly avoids.

If a needed concept is not in the domain language yet, either it is invented language the project does not use (reconsider) or there is a real gap to resolve with the user.

## Flag ADR conflicts

If output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders), but worth reopening because…_
