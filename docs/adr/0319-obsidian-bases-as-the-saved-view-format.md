---
type: ADR
id: "0319"
title: "Obsidian Bases files become the saved View format"
status: active
date: 2026-12-02
supersedes: "0301 (saved View format only)"
---

## Context

ADR 0301 stores each saved View as a YAML file in `views/*.yml`, with an optional `presentation` mapping for its layout. That format is Tolaria-only: a vault opened in Obsidian shows none of its Views. Obsidian Bases stores a saved view as a `.base` YAML file anywhere in the vault: file-level `filters` (expression strings in `and` / `or` / `not` groups), optional `formulas` and `properties`, and a list of `views`, each with a `type` (`table`, `cards`, …), a `name`, its own `filters`, `order` (visible columns) and `sort`.

Luca wants saved Views to be Obsidian Bases compatible, with `.base` as the canonical format in the end (TOL-389, decided 2026-12-02: "let's move forward with the 255 and 389").

## Decision

**`.base` becomes the saved View format, in four steps. Step 1 (this ADR's first change) reads `.base` files as read-only saved Views behind the `obsidian_bases` feature flag.** This supersedes the View format part of ADR 0301. ADR 0301 still governs layouts, the layout registry and `layouts/*.yml`.

### The four steps

1. **Reader, behind a flag (TOL-389).** With `obsidian_bases` on, every `.base` file in the vault (hidden folders skipped) appears as a saved View after the `views/*.yml` Views. The reader never writes, renames or deletes a `.base` file. `views/*.yml` loading and writing, and `layouts/*.yml`, are unchanged.
2. **One-time migration.** Each `views/*.yml` converts to a `.base` file; the old files move to a backup folder and a migration marker goes in the vault settings. A View that fails to convert stays YAML and shows a warning. `layouts/*.yml` stays. Every filter operator gets a Bases expression with a round-trip test, and Obsidian must open the migrated files.
3. **Mobile reader.** The mobile app reads `.base` Views one release before step 2 turns on.
4. **Drop the YAML reader** after a few stable releases. The backup importer stays.

### One View model

Both formats load into the same `ViewFile` / `ViewDefinition` model (`filters` group tree, `sort`, `listPropertiesDisplay`, `icon`, `color`, `order`, `presentation`), so selection, counts, sorting and every layout work the same way. The Rust reader is `src-tauri/src/vault/base_views.rs` (command `list_base_views`); the frontend merges its result in `src/utils/baseViews.ts`. A `.base` View's identity is its vault-relative path (e.g. `projects.base`), and its name is the file name without the extension.

Each `.base` file is one View built from the file-level `filters`, the first `views` entry's `filters` (both must match), its first `sort` entry and its `order` list. Bases expressions convert as follows; anything else is unsupported:

| Bases | Tolaria filter |
|---|---|
| `and` / `or` groups, `&&` / `\|\|`, parentheses | `all` / `any` groups |
| `not` group, `!expr` | the inverse operator, by De Morgan (no inverse for dates → unsupported) |
| `file.hasTag("a", "b")` | `tags` `any_of` (leading `#` dropped) |
| `file.hasProperty("p")` | `p` `is_not_empty` |
| `p == v`, `p != v` (also `note.p`, `file.name`, `file.tags`) | `equals`, `not_equals` |
| `p < date("…")`, `p > date("…")`, `today()`, `now()` | `before`, `after` |
| `p.contains(v)` | `contains` |
| `p.isEmpty()`, bare `p` | `is_empty`, `is_not_empty` |

### Unsupported parts

An expression Tolaria cannot evaluate (for example `file.inFolder`, numeric `>`, `>=`, arithmetic, `formula.*`) matches no notes instead of being ignored, so a View never shows notes the file would have excluded. Each formula, unsupported filter and unreadable file is returned as a warning; the sidebar shows a warning icon on that View with the expressions in its tooltip. Other Views keep working.

### Tolaria-specific view keys

Settings Obsidian has no place for live under a `tolaria` mapping inside a `views` entry, which Obsidian ignores:

```yaml
views:
  - type: table
    name: Projects
    tolaria:
      icon: rocket
      color: blue
      order: 2
      presentation:     # same shape as ADR 0301's View presentation
        type: kanban    # list | kanban | calendar | graph
        groupBy: status
        collapsedColumns: [done]
```

### Feature flag

`obsidian_bases` is listed in `DISABLED_FEATURE_FLAGS`, so it is off in Stable builds and, since 2026-12-15, on in Alpha builds; `ff_obsidian_bases` in localStorage overrides both for QA. With the flag off no `.base` file is read.

## Consequences

- With the flag off, Views are exactly as before.
- `.base` Views are read-only in step 1: the sidebar offers no edit, rename, customize or delete for them, reordering skips them, and layout or sort changes on them are not saved. The Rust view commands reject any filename that does not end in `.yml`, so no code path can write one.
- Unsupported Bases features (formulas, folders, links, numeric comparisons, several views per file) are reported, not approximated; later cards can widen the table above.
- Step 2 has to write `.base` files whose expressions this reader maps back to the same filters.

## Alternatives

- **Keep YAML and export `.base`**: two formats to keep in sync forever. Rejected.
- **`@type32/obsidian-bases-parser`**: covers the file structure, but Tolaria still has to map expressions onto its own filter model, and `serde_yaml` already parses the file in Rust where Views are scanned. Not used.
- **Ignoring unsupported filters**: would show notes Obsidian hides. Rejected in favour of matching nothing plus a warning.
