---
type: ADR
id: "0354"
title: "A note exports as a Word file or a Textbundle from the note's menu, written by the Rust backend"
status: active
date: 2026-12-28
---

## Context

Tolaria exports a note as PDF through the webview's print path (ADR 0136). Users of technical
and scientific notes asked for a Word file and a Textbundle too (TOL-663). Both formats need the
note's images, which live in the vault, and a Word file is a zipped Office Open XML package.

Comparable apps put these exports next to each other:

- **Bear** — the note's "…" menu → Export as → PDF, HTML, DOCX, TextBundle and more.
- **iA Writer** — File → Export → PDF, Microsoft Word, HTML, TextBundle.
- **Ulysses** — one export panel with PDF, DOCX and TextBundle side by side.

## Decision

**"Export note as Word" and "Export note as Textbundle" sit right under "Export note as PDF" in
the open note's "More actions" menu, on the desktop app. The Rust command
`export_note_document` asks for the destination in a native save dialog and writes the file;
the note itself is only read.**

- **The backend owns the destination.** The webview sends the format, the vault, the note path,
  the Markdown on screen and a suggested filename. It never sends an output path.
- **Word** (`note_export::docx`): a small block-level Markdown reader (headings, paragraphs,
  lists and task lists, quotes, code blocks, tables as monospace lines, rules) and inline styles
  (bold, italic, code, strikethrough, links and wikilinks as their text). PNG, JPEG and GIF
  images are embedded at their pixel size, capped to the page width. Anything else, a remote
  image or a file over 50 MB stays as its alt text. Frontmatter is left out.
- **Textbundle** (`note_export::textbundle`): a `.textbundle` folder with `info.json`
  (version 2), `text.md` (the note's Markdown, frontmatter included, with image links pointed at
  the copies) and `assets/`. It is built in a temporary folder beside the target and then moved
  in place. An existing folder is replaced only when it is itself a Textbundle (a real folder
  with a Textbundle `info.json` and only Textbundle entries).
- **Images resolve only inside the vault**: relative to the note, then to the vault root, after
  canonicalising; anything that leaves the vault is not read.
- **New direct dependency**: `zip` 4.6 without default features (stored entries only). It was
  already in the lockfile through the updater, so no new crate is downloaded.
- The web app does not show these items: it has no native exporter.

## Consequences

- PDF export is unchanged.
- Markdown that the small reader does not understand (footnotes, HTML blocks, nested quotes)
  reaches Word as plain paragraphs, never lost.
- PostHog events `note_document_exported` and `note_document_export_failed` carry only the
  format and a failure reason.
- A Textbundle is a folder on Linux and Windows; macOS shows it as a single document.
