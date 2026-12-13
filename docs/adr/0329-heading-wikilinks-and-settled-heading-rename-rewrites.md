---
type: ADR
id: "0329"
title: "Heading wikilinks and settled heading-rename link rewrites"
status: active
date: 2026-12-09
---

## Context

Tolaria's wikilinks pointed only at whole notes. Users who move between Tolaria and Obsidian write links to a section of a note as `[[Note#Heading]]`, and Tolaria treated the `#Heading` part as part of the note name, so such links were broken (TOL-489). Supporting them touches every place that reads a link target: resolution ([ADR 0035](0035-path-suffix-wikilink-resolution.md)), relationship and backlink detection ([ADR 0010](0010-dynamic-wikilink-relationship-detection.md)), and the vault-wide link rewrite of a note rename ([ADR 0075](0075-crash-safe-note-rename-transactions.md)).

Heading links also add a new way for links to break: the user edits the heading text. Tolaria autosaves while the user types, so a heading passes through partial values ("Pla", "Plan", "Plan for Q1") and can be briefly empty. Note titles can also contain `#` (for example "C# Notes"), so a `#` in a link does not always start a heading.

## Decision

**Tolaria accepts the Obsidian heading-link form, parses it in one place, matches headings by a loose key, keeps the heading part through resolution and note renames, and rewrites links to a renamed heading only once the rename has settled. A `#` that belongs to a note title wins over the heading split.**

1. **Syntax.** The vault link syntax adds `[[Note#Heading]]`, `[[path#Heading|Label]]` and `[[#Heading]]` (a heading in the same note). Links stay plain Markdown; no IDs are written into the target note.
2. **One parser.** `src/utils/wikilinkHeadings.ts` owns the split of a target into note part and heading, the heading comparison key, heading extraction from Markdown, rename detection and link rewrites. `headingLinkKey` ignores case, punctuation, emoji and spacing, so `[[Note#plan for q1]]` matches `## 🗓 Plan for Q1!`.
3. **Resolution, backlinks and note renames ignore or keep the heading.** Resolution and backlinks use only the note part, so a heading link counts as a link to the note. The note-rename rewrite (`src-tauri/src/vault/rename_links.rs`) keeps the `#Heading` fragment and the `|label` part when it retargets a link.
4. **Settled heading-rename rewrites.** `useSaveNote` only records each save (`headingRenameLinks.ts` keeps the content from before the first unsettled save and the latest save). When the user leaves the note, or a late save of a no-longer-active note lands, `useVaultHeadingRenameLinks` compares the two. If exactly one heading changed in place (same heading count, the old key is gone and the new key is new), it rewrites `[[Note#Old]]` to `[[Note#New]]` in the other notes that list the note in `outgoingLinks`, through each note's workspace backend, and announces the write through `onInternalVaultWrite`. Any other change (headings added, removed, reordered, or more than one changed) rewrites nothing.
5. **`#` in note titles.** `wikilinkHeadingParts` in `src/utils/wikilink.ts` first tries the whole target as a note; only if that does not resolve does it split at a `#` whose left side resolves to a note. `[[C# Notes]]` therefore links to the note "C# Notes", and renaming a note "C" leaves `[[C# Notes]]` alone.

## Alternatives considered

- **Heading links with settled rewrites** (chosen): compatible with Obsidian vaults and readable in plain Markdown; links survive heading edits without other notes changing mid-typing. Cost: rename detection is a heuristic, and a heading rename made outside Tolaria, or mixed with other heading changes in one session, is not followed.
- **Block IDs (`[[Note#^id]]`)**: stable across heading edits with no rewrite needed. Rejected as the primary form because it writes `^id` markers into the target note, users must create them before linking, and most existing Obsidian links use headings. Block links are not resolved by this decision and may be added later.
- **No link rewrite on heading rename**: simplest and never touches other notes. Rejected because editing a heading would silently break every link to it, with only the dashed "heading missing" style to show it.
- **Rewrite on each save**: follows renames immediately. Rejected because autosave would write each partial or briefly empty heading into other notes and produce churn and Git noise across the vault while the user is still typing.

## Consequences

- `src/utils/wikilinkHeadings.ts` is the single owner of heading-link parsing and rewriting; new link consumers must use it (and `wikilinkHeadingParts` for `#`-in-title handling) instead of splitting on `#` themselves. The Rust note-rename rewrite in `rename_links.rs` mirrors the same rules and must stay in step.
- `src/hooks/noteHeadingIndex.ts` keeps per-note heading lists from the note content cache; links render as `Note › Heading`, show a partly broken style when the heading is missing, and `[[Note#` autocomplete lists the note's headings.
- Other notes change only when the user leaves a note whose single heading changed; those writes go through the workspace backend and the internal-write channel like any other vault write.
- Heading renames made by external editors or Git pulls, and ambiguous multi-heading edits, leave existing links pointing at the old heading text; the link still opens the note.
- Revisit this decision if Tolaria adds block IDs or a stable per-heading anchor.
