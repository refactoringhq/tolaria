---
type: ADR
id: "0362"
title: "Callouts are Tolaria's admonition blocks, with a style picker in the rich editor"
status: active
date: 2026-12-31
amends: "0160"
---

## Context

Users moving from Obsidian asked for "admonition" blocks whose style they can configure (TOL-690), naming the Obsidian Admonition plugin. Its README documents two syntaxes side by side: Obsidian's native `> [!type]` callout and its own `ad-type` code blocks; its custom types add an icon and a color to a type name. Notion's callout block changes its look from the block itself (click the icon, pick another). GitHub alerts use the same `> [!TYPE]` blockquote syntax with a fixed set of types.

Tolaria already renders `> [!type]` callouts ([ADR 0160](0160-editable-markdown-durable-callout-blocks.md), [ADR 0167](0167-non-collapsible-callout-scope.md)), but changing a callout's type was a raw-mode edit only.

## Decision

- Callouts are Tolaria's admonition control. No second block type or syntax is added.
- The icon in a callout's header is a button that opens a menu of the 13 default callout styles (icon, label, a check on the current one). Picking one updates the block's `calloutType` prop and keeps its title and body, so the file gets the new `> [!type]` marker through the existing serializer.
- Picking the current style (including an alias of it, such as `hint` for `tip`) does nothing, so aliases in existing notes are not rewritten.
- The change emits `editor_callout_style_changed` with the canonical type only.
- This amends ADR 0160's "editing marker type remains a raw-mode operation". Titles and the `ad-type` code-block syntax stay out of scope: titles are still edited in raw mode, and `ad-type` code blocks keep rendering as code blocks; the `> [!type]` form already moves over unchanged.

## Consequences

- Existing callouts keep their content, Markdown and look; the header gains only a hover and focus state on the icon.
- A style change is an ordinary block-prop edit, so it goes through autosave, undo and raw mode like any other edit.
- User-defined styles (custom colors and icons per type) would need a settings surface and a theming decision; they are not part of this decision.
