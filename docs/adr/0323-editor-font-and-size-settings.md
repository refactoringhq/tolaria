---
type: ADR
id: "0323"
title: "Editor font and font size are installation-local Settings choices"
status: active
date: 2026-12-04
---

## Context

People asked how to change the editor font and font size (TOL-509). Tolaria only had whole-app zoom, which scales every surface together. Editor typography came from `src/theme.json` and was inlined as CSS custom properties (`--editor-font-family`, `--editor-font-size`, heading sizes) on the editor containers by `useEditorTheme`.

Comparable tools:

- **Obsidian** (Settings > Appearance > Font): a free-text "Text font" field that takes any installed font name, with the default stack as fallback, and a "Font size" slider. Headings scale with the body size. Ctrl/Cmd+scroll zoom stays separate.
- **VS Code**: `editor.fontFamily` is a free-text CSS font list, `editor.fontSize` a number. Window zoom (`window.zoomLevel`) is a separate setting.
- **iA Writer**: a short curated choice (Mono, Duo, Quattro) plus text-size steps; no arbitrary fonts.

## Decision

- Settings > Appearance gets two rows: **Editor font** and **Editor font size**. They are stored as installation-local `settings.editor_font_family` and `settings.editor_font_size` (`null` = theme default: Inter at 15 px).
- Editor font is a Select with iA Writer-style presets (Default (Inter), System font, Serif, Monospace) plus **Custom…**, which shows a text field for any installed font name, like Obsidian and VS Code. Presets are stored as `system` / `serif` / `mono`; a custom name is stored as typed (trimmed, quotes and CSS punctuation removed, at most 100 characters). A custom font falls back to the default stack when it is not installed.
- Editor font size is a Select of common pixel sizes (12–28 px). Stored sizes outside 10–32 are dropped back to the default. A Select matches the other Settings rows and avoids a slider's in-between values.
- `useEditorTypography` (called from `useAppPreferences`, so every app window follows it) writes `--editor-user-font-family` and `--editor-font-scale` on `<html>` only when a choice differs from the default. `useEditorTheme` now emits `--editor-font-family: var(--editor-user-font-family, <theme stack>)` and every theme `*-font-size` as `calc(<theme px> * var(--editor-font-scale, 1))`, so body text, headings, inline code and tables scale together while the theme stays the single source of defaults.
- Whole-app zoom is untouched: it remains native webview zoom and multiplies on top of the editor size.

## Consequences

- Rich-text notes follow the chosen font and size immediately after Save and after a restart.
- Inline code keeps its monospace font; the raw Markdown editor keeps its own monospace font and size.
- Mobile and web are not affected; they do not read these desktop settings.
- Tolaria does not enumerate installed fonts; a mistyped custom name silently shows the default font.
