import type { CellStyle } from '@ironcalc/wasm'
import type { Model } from '@ironcalc/workbook'
import {
  cellAddressToIndexes,
  columnIndexFromName,
  columnNameFromOneBasedIndex,
  emptySheetMetadata,
  metadataCellAddress,
  type SheetBorderMetadata,
  type SheetCellMetadata,
  type SheetMetadata,
} from './sheetMetadata'
import { parseSheetMarkdownCell } from './sheetMarkdownCell'
import { isAutoFittedSheetColumnWidth } from './sheetColumnAutoFit'
import { SHEET_WIKILINK_FONT_COLOR } from './sheetWikilinkModelBridge'
import {
  boundedSheetIndex,
  combinedBounds,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_FONT_COLOR,
  DEFAULT_FONT_SIZE,
  DEFAULT_FROZEN_COLUMNS,
  DEFAULT_FROZEN_ROWS,
  DEFAULT_ROW_HEIGHT,
  DEFAULT_SHOW_GRID_LINES,
  DEFAULT_VERTICAL_ALIGN,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  SELECTED_METADATA_CELL_LIMIT,
  SHEET_INDEX,
  sheetCellContainsWikilink,
  type UsedArea,
  type UsedBounds,
  type UsedCell,
} from './sheetWorkbookShared'

function previousMetadataBounds(metadata: SheetMetadata): UsedBounds {
  const rowCount = Object.keys(metadata.rows)
    .reduce((max, row) => Math.max(max, boundedSheetIndex(Number(row), MAX_SHEET_ROWS)), 0)
  const columnCount = Object.keys(metadata.columns)
    .reduce((max, column) => Math.max(max, boundedSheetIndex(columnIndexFromName(column) ?? 0, MAX_SHEET_COLUMNS)), 0)

  return { rowCount, columnCount }
}

function borderSide(border: CellStyle['border'], side: 'bottom' | 'left' | 'right' | 'top') {
  switch (side) {
    case 'bottom': return border.bottom
    case 'left': return border.left
    case 'right': return border.right
    case 'top': return border.top
  }
}

function extractBorderMetadata(
  border: CellStyle['border'],
  side: 'bottom' | 'left' | 'right' | 'top',
): SheetBorderMetadata | undefined {
  const item = borderSide(border, side) as { color?: string; style?: string } | undefined
  if (!item?.style) return undefined
  return item.color ? { color: item.color, style: item.style } : { style: item.style }
}

function nonDefaultValue<T>(value: T | null | undefined, defaultValue: T): T | undefined {
  return value && value !== defaultValue ? value : undefined
}

function extractFontFlagMetadata(font: CellStyle['font']): SheetCellMetadata {
  const metadata: SheetCellMetadata = {}
  if (font.b) metadata.bold = true
  if (font.i) metadata.italic = true
  if (font.u) metadata.underline = true
  if (font.strike) metadata.strike = true
  return metadata
}

function extractFontMetadata(font: CellStyle['font']): SheetCellMetadata {
  const metadata = extractFontFlagMetadata(font)
  const fontSize = nonDefaultValue(font.sz, DEFAULT_FONT_SIZE)
  const fontColor = nonDefaultValue(font.color, DEFAULT_FONT_COLOR)
  if (fontSize !== undefined) metadata.fontSize = fontSize
  if (fontColor !== undefined) metadata.fontColor = fontColor
  return metadata
}

function extractAlignmentMetadata(alignment: CellStyle['alignment']): SheetCellMetadata {
  const metadata: SheetCellMetadata = {}
  const horizontalAlign = nonDefaultValue(alignment?.horizontal, 'general')
  const verticalAlign = nonDefaultValue(alignment?.vertical, DEFAULT_VERTICAL_ALIGN)
  if (horizontalAlign !== undefined) metadata.horizontalAlign = horizontalAlign
  if (verticalAlign !== undefined) metadata.verticalAlign = verticalAlign
  if (alignment?.wrap_text) metadata.wrapText = true
  return metadata
}

function extractCellMetadata(style: CellStyle): SheetCellMetadata {
  const metadata: SheetCellMetadata = {
    ...extractFontMetadata(style.font),
    ...extractAlignmentMetadata(style.alignment),
  }
  if (style.num_fmt && style.num_fmt !== 'general') metadata.numFmt = style.num_fmt
  if (style.fill.fg_color) metadata.fillColor = style.fill.fg_color
  const borderTop = extractBorderMetadata(style.border, 'top')
  const borderRight = extractBorderMetadata(style.border, 'right')
  const borderBottom = extractBorderMetadata(style.border, 'bottom')
  const borderLeft = extractBorderMetadata(style.border, 'left')
  if (borderTop !== undefined) metadata.borderTop = borderTop
  if (borderRight !== undefined) metadata.borderRight = borderRight
  if (borderBottom !== undefined) metadata.borderBottom = borderBottom
  if (borderLeft !== undefined) metadata.borderLeft = borderLeft
  return metadata
}

function hasCellMetadata(metadata: SheetCellMetadata): boolean {
  return Object.keys(metadata).length > 0
}

function mergeCellMetadata(left: SheetCellMetadata, right: SheetCellMetadata): SheetCellMetadata {
  return { ...left, ...right }
}

function removeDefaultWikilinkVisualMetadata(metadata: SheetCellMetadata): SheetCellMetadata {
  const cleaned = { ...metadata }
  if (cleaned.fontColor?.toLowerCase() === SHEET_WIKILINK_FONT_COLOR) Reflect.deleteProperty(cleaned, 'fontColor')
  if (cleaned.underline === true) Reflect.deleteProperty(cleaned, 'underline')
  return cleaned
}

function addCellCandidate({
  candidates,
  column,
  row,
}: {
  candidates: Map<string, UsedCell>
  column: number
  row: number
}): void {
  if (row < 1 || row > MAX_SHEET_ROWS || column < 1 || column > MAX_SHEET_COLUMNS) return
  candidates.set(metadataCellAddress(row, column), { row, column })
}

function selectedMetadataBounds(model: Model): { endColumn: number; endRow: number; startColumn: number; startRow: number } | null {
  const view = model.getSelectedView()
  if (view.sheet !== SHEET_INDEX) return null

  const startRow = boundedSheetIndex(Math.min(view.range[0], view.range[2]), MAX_SHEET_ROWS)
  const endRow = boundedSheetIndex(Math.max(view.range[0], view.range[2]), MAX_SHEET_ROWS)
  const startColumn = boundedSheetIndex(Math.min(view.range[1], view.range[3]), MAX_SHEET_COLUMNS)
  const endColumn = boundedSheetIndex(Math.max(view.range[1], view.range[3]), MAX_SHEET_COLUMNS)
  if (startRow === 0 || endRow === 0 || startColumn === 0 || endColumn === 0) return null
  const selectedCellCount = (endRow - startRow + 1) * (endColumn - startColumn + 1)
  if (selectedCellCount > SELECTED_METADATA_CELL_LIMIT) return null

  return { endColumn, endRow, startColumn, startRow }
}

function addSelectedCellCandidates(model: Model, candidates: Map<string, UsedCell>): void {
  const bounds = selectedMetadataBounds(model)
  if (!bounds) return

  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    for (let column = bounds.startColumn; column <= bounds.endColumn; column += 1) {
      addCellCandidate({ candidates, column, row })
    }
  }
}

function metadataCellCandidates(model: Model, previousMetadata: SheetMetadata, usedArea: UsedArea): UsedCell[] {
  const candidates = new Map<string, UsedCell>()

  for (const cell of usedArea.cells) addCellCandidate({ candidates, column: cell.column, row: cell.row })
  for (const cell of Object.keys(previousMetadata.cells)) {
    const indexes = cellAddressToIndexes(cell)
    if (indexes) addCellCandidate({ candidates, column: indexes.column, row: indexes.row })
  }
  addSelectedCellCandidates(model, candidates)

  return Array.from(candidates.values())
}

function extractSheetSettingsMetadata(model: Model, metadata: SheetMetadata): void {
  const showGridLines = model.getShowGridLines(SHEET_INDEX)
  const frozenRows = model.getFrozenRowsCount(SHEET_INDEX)
  const frozenColumns = model.getFrozenColumnsCount(SHEET_INDEX)

  if (showGridLines !== DEFAULT_SHOW_GRID_LINES) metadata.showGridLines = showGridLines
  if (frozenRows !== DEFAULT_FROZEN_ROWS) metadata.frozenRows = frozenRows
  if (frozenColumns !== DEFAULT_FROZEN_COLUMNS) metadata.frozenColumns = frozenColumns
}

function extractSheetColumnMetadata(model: Model, metadata: SheetMetadata, bounds: UsedBounds): void {
  for (let column = 1; column <= bounds.columnCount; column += 1) {
    const width = model.getColumnWidth(SHEET_INDEX, column)
    if (width !== DEFAULT_COLUMN_WIDTH && !isAutoFittedSheetColumnWidth(model, column, width)) {
      metadata.columns[columnNameFromOneBasedIndex(column)] = { width }
    }
  }
}

function extractSheetRowMetadata(model: Model, metadata: SheetMetadata, bounds: UsedBounds): void {
  for (let row = 1; row <= bounds.rowCount; row += 1) {
    const height = model.getRowHeight(SHEET_INDEX, row)
    if (height !== DEFAULT_ROW_HEIGHT) {
      metadata.rows[String(row)] = { height }
    }
  }
}

function extractSheetCellMetadata(model: Model, metadata: SheetMetadata, previousMetadata: SheetMetadata, usedArea: UsedArea): void {
  for (const { row, column } of metadataCellCandidates(model, previousMetadata, usedArea)) {
    const markdownCell = parseSheetMarkdownCell(model.getCellContent(SHEET_INDEX, row, column))
    const extractedMetadata = mergeCellMetadata(
      extractCellMetadata(model.getCellStyle(SHEET_INDEX, row, column)),
      markdownCell.metadata,
    )
    const cellMetadata = sheetCellContainsWikilink({ value: markdownCell.value })
      ? removeDefaultWikilinkVisualMetadata(extractedMetadata)
      : extractedMetadata
    if (hasCellMetadata(cellMetadata)) {
      metadata.cells[metadataCellAddress(row, column)] = cellMetadata
    }
  }
}

export function extractSheetMetadata(model: Model, previousMetadata: SheetMetadata, usedArea: UsedArea): SheetMetadata {
  const bounds = combinedBounds(usedArea, previousMetadataBounds(previousMetadata))
  const metadata = emptySheetMetadata()

  extractSheetSettingsMetadata(model, metadata)
  extractSheetColumnMetadata(model, metadata, bounds)
  extractSheetRowMetadata(model, metadata, bounds)
  extractSheetCellMetadata(model, metadata, previousMetadata, usedArea)
  return metadata
}
