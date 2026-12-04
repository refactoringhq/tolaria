---
type: ADR
id: "0323"
title: "Desktop table column alignment lives in Markdown separator markers"
status: active
date: 2026-12-04
---

## Context

TOL-510 asks for two table operations in the desktop editor: align a column's text left, center or right, and move a column left or right. BlockNote already shows a drag handle above each column with a menu (delete, add left, add right), and cells carry a `textAlignment` prop, but BlockNote's Markdown parser drops GFM alignment markers and Tolaria's direct serializer always wrote `---`. So an aligned table lost its alignment on the next save.

Comparables: Obsidian's table editor puts "Align left / center / right" and "Move column left / right" in the cell context menu; Notion keeps column actions in the column handle menu; Typora puts alignment buttons in a table toolbar and column moves in its Table menu. All of them store alignment per column, which is the only alignment GFM Markdown can store. ADR 0189 already gives mobile a Markdown-first alignment contract.

## Decision

- The column actions go in the existing BlockNote column handle menu (the dots above a column), after BlockNote's add/delete items: **Align left**, **Align center**, **Align right** (the current choice has a check mark), then **Move column left** / **Move column right** (hidden at the table edge). This keeps every column action in one place, as Notion and Obsidian do, without adding a new toolbar. Rows keep BlockNote's default menu.
- Alignment is per column. Choosing it sets `textAlignment` on every cell in that column, and saving writes the column's marker from the first row's cell: right → `---:`, center → `:---:`, left → `---`. Left is Markdown's default, and BlockNote cannot tell an explicit `:---` from a plain `---` (both parse as `left`), so writing `:---` for left would rewrite every untouched table on save.
- On load, `preProcessTableAlignments` puts a private-use placeholder carrying the column markers in the first header cell (it includes a random per-session nonce, so text typed in a note can never pass for it), and `injectTableAlignments` turns it into cell props after BlockNote or the fast worker parser has run, then removes any stray placeholder. This matches the table cell line-break bridge.
- When a note falls back to BlockNote's lossy serializer, `restoreLossyTableAlignments` writes the markers into its separator rows, but only when the number of tables found matches the document's tables.
- Moving a column swaps that column with its neighbour in every row, and swaps its stored width too. Column actions only show for plain grids (no merged cells), since Markdown cannot save spans.
- The new menu items are hidden in the web build; this card covers desktop only. The Markdown round-trip fix runs everywhere, so a note edited on the web keeps its alignment.

## Consequences

- Aligned tables survive saves and reloads; files with `:---` (explicit left) are saved as `---`, which looks the same everywhere.
- Mixed alignment inside one column (for example from pasted HTML) is saved as the first row's alignment.
- PostHog gets `editor_table_column_aligned` (`alignment`) and `editor_table_column_moved` (`direction`).
