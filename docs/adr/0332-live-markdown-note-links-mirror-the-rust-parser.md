---
type: ADR
id: "0332"
title: "Live Markdown note links use a TypeScript mirror of the Rust parser in the idle metadata worker"
status: active
date: 2026-12-12
---

## Context

TOL-86 made the Rust save/scan parser (`src-tauri/src/vault/parsing.rs` and `parsing/markdown_resolution.rs`) count standard Markdown links such as `[B](b.md)` in `outgoingLinks`. While the user types, `outgoingLinks` comes from the renderer instead: `useEditorSaveWithLinks` schedules `editorEntryMetadata.worker.ts` at an idle callback after each edit, and the same worker result is applied again on save. That path only knew `[[wikilinks]]`, so a new Markdown link did not reach Backlinks until the next vault scan, and saving a note dropped Markdown links the scan had found. An earlier attempt to parse links on the keystroke path failed the Linux typing-speed gate (47 ms against 43.8 ms, 35 ms on `main`).

Obsidian and Logseq both update backlinks from their in-memory index after an edit settles (Obsidian's metadata cache re-parses the changed file shortly after typing stops; Logseq re-indexes the block's refs when the block is saved to its database), not on every keystroke.

## Decision

- A typed Markdown link reaches Backlinks on the same idle worker pass as a typed `[[wikilink]]`. Nothing runs on the keystroke path.
- The worker parses Markdown link destinations with a TypeScript port of the TOL-86 Rust rules (`markdownCodeStripping.ts`, `markdownLinkDestinations.ts`, `markdownLinkPath.ts`). It returns candidate paths only; it holds no vault state.
- The main thread resolves candidates against the open vault's entries (`markdownNoteLinkTargets.ts`): the target must be an existing `.md` entry inside the source note's vault, and the stored target is its vault-relative path without the extension, exactly as Rust stores it. `useMarkdownLinkVault` publishes the entries and vault root from the main app; when nothing is published, Markdown links are dropped as before.
- Like Rust, Markdown links are read from the body without frontmatter, and a link nested inside the destination of a link that resolved is skipped. The worker reports where each destination starts and ends so the main thread can apply that skip after resolving.
- The TypeScript tests (`markdownNoteLinkTargets.test.ts`) repeat the Rust `markdown_links_tests.rs` and `markdown_resolution_tests.rs` cases. A change to either parser changes both, with the shared cases kept in step.

## Alternatives considered

- **Call Rust over IPC on each idle pass.** Rejected: an async round trip per edit, plus a file read of the unsaved buffer is not possible, so the note content would cross IPC on every pause.
- **Parse on the keystroke path.** Rejected: it is what slowed typing in the TOL-86 pre-push runs.
- **Check the filesystem from the renderer.** Not available in a worker; the entries list is what Backlinks matches against anyway.

## Consequences

Two parsers must stay in step; the mirrored tests are the guard. The renderer cannot see symlinks, files outside the entry list, missing folders walked through with `..` (`missing/../b.md`), or macOS case-insensitive matches, so in those rare cases the live result can differ from Rust until the next scan. The path index is rebuilt only when a note path changes, not on each live entry update.
