---
type: ADR
id: "0355"
title: "Word and Textbundle exports go straight into an export folder set in Settings, Downloads by default"
status: active
date: 2026-12-28
---

## Context

ADR 0354 had `export_note_document` ask for the destination in a native save dialog on every
export. A user asked for exports to land in Downloads by default, or better in a folder they set
in Settings (TOL-665, Discord #help).

Comparable apps:

- **Chrome / Edge** — Settings → Downloads: "Location" shows the folder (Downloads by default)
  with a **Change** button; files are saved there without asking, and a name that is taken gets
  a number (`file (1).pdf`).
- **Typora** — Preferences → Export → "Default folder for exported file": auto, same folder as
  the document, or a custom location; the save dialog still opens, pre-filled.
- **Zettlr** — Preferences → Export: the target directory (temporary or next to the file); the
  export is written there without a dialog.

## Decision

**Follow the browser model. Settings has an "Export" section with one "Export folder" row: the
current folder (Downloads until changed), a "Change…" button that opens the folder picker, and
"Use Downloads" once a folder is set. Word and Textbundle exports are written straight into that
folder, without a dialog.** This replaces only the destination part of ADR 0354; formats and
content are unchanged.

- `settings.json` stores `export_folder` (absolute paths only; blank or relative values are
  dropped). Unset means the system Downloads folder (`dirs::download_dir`, else `~/Downloads`).
- **The backend still owns the destination**: the webview never sends an output path; the Rust
  command reads the setting itself.
- **Never replace a file**: a taken name becomes `Title (1).docx`, `Title (2).docx`… The
  "replace an older Textbundle" path of ADR 0354 is no longer reached from the menu.
- **A set folder that is gone is an error** shown in the toast ("Choose another one in
  Settings"), never a silent fallback to Downloads.
- **Fallback**: only when neither the set folder nor a Downloads folder exists does the save
  dialog of ADR 0354 open.
- The toast names the file and its folder ("Exported Title.docx to Downloads").
- The section is desktop only; the web app has no exporter.
- PostHog `export_folder_changed` carries only `custom_folder` (1 for a folder the user set, 0 for Downloads), never the path.

We did not copy Typora's pre-filled dialog (the reporter asked to skip choosing each time) or
Chrome's "Ask where to save each file" switch; that switch can be added later if people miss the
dialog.

## Consequences

- PDF export still goes through the system print dialog (ADR 0136); its destination is chosen
  there and does not follow this setting.
- Users who relied on renaming in the save dialog now rename the file afterwards.
