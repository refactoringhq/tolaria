---
type: ADR
id: "0342"
title: "Sheet columns fit their content unless the note saves a width"
status: active
date: 2026-12-26
---

## Context

Sheet notes open every column at IronCalc's 125px default, so long headers
spill over their neighbours and short columns waste space (TOL-626). Most sheet
notes are plain CSV written by hand or by other tools and never carry `_sheet`
column widths. Google Sheets, Excel and Numbers never resize text columns on
their own; they fit a column only when the user double-clicks its border or
picks "Fit to data" / "AutoFit Column Width" / "Fit Width to Content". Those
apps store a width for every column, though, while a Tolaria sheet without
saved widths has no width the user chose.

## Decision

**When the sheet editor opens a sheet, every column with no saved width is
fitted to its widest cell, and the fitted width is never written to the note.**

- The fit measures each cell's formatted value per line with the cell's font
  size, weight and style, adds IronCalc's own 8px text padding, and clamps the
  result to 40-480px so a paragraph cell cannot produce a huge column.
- A width saved in `_sheet.columns` is the user's choice and is never changed.
- Fitted widths are remembered per workbook model. Serialization skips a
  column whose width still equals its fitted width; a width the user changes
  after the fit (drag, or IronCalc's double-click border fit) is saved as usual.
- External workbooks built for cross-note formulas are not fitted.
- The fit is bounded by the serialization scan limits: only columns 1-200
  (`DEFAULT_SERIALIZATION_SCAN_COLUMNS`) and rows 1-1000
  (`DEFAULT_SERIALIZATION_SCAN_ROWS`) are measured, so opening a very large
  sheet stays fast. Columns past 200 keep the default width; cells past row
  1000 do not widen their column.

## Options considered

- **Fit unsaved columns on open, display-only** (chosen): readable by default,
  no file churn, and manual widths keep priority.
- **Manual fit only (double-click border / menu command)**: matches the desktop
  spreadsheet apps, but every plain CSV sheet would still open unreadable.
- **Fit on open and save the widths**: would rewrite notes the user only opened
  and turn every fitted width into a "manual" one that never re-fits.

## Consequences

- Column layout depends on content: a sheet re-fits each time it opens (or is
  rebuilt after an external change), not while the user types.
- Inserting or deleting a column after the fit can shift a fitted width onto a
  neighbour; that width is then saved as if the user had set it.
- Without `OffscreenCanvas` (for example jsdom) the fit is skipped and columns
  keep the default width.
