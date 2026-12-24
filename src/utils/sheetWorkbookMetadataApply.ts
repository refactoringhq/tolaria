import type { Area as IronCalcArea, BorderType } from '@ironcalc/wasm'
import type { Model } from '@ironcalc/workbook'
import {
  cellAddressToIndexes,
  columnIndexFromName,
  type SheetBorderMetadata,
  type SheetCellMetadata,
  type SheetMetadata,
} from './sheetMetadata'
import { normalizeSheetColorForIronCalc } from './sheetIronCalcColor'
import { DEFAULT_FONT_COLOR, DEFAULT_FONT_SIZE, SHEET_INDEX } from './sheetWorkbookShared'

const SHEET_BORDER_TYPES = {
  bottom: 'Bottom' as BorderType,
  left: 'Left' as BorderType,
  right: 'Right' as BorderType,
  top: 'Top' as BorderType,
}

function applyCellStyleValue(
  model: Model,
  area: IronCalcArea,
  value: string | number | boolean | undefined,
  stylePath: string,
): void {
  if (value !== undefined) model.updateRangeStyle(area, stylePath, String(value))
}

function applyCellColorStyleValue(
  model: Model,
  area: IronCalcArea,
  value: string | undefined,
  stylePath: string,
): void {
  const color = normalizeSheetColorForIronCalc(value)
  if (color) model.updateRangeStyle(area, stylePath, color)
}

function applyCellFontSize(model: Model, area: IronCalcArea, metadata: SheetCellMetadata): void {
  if (metadata.fontSize === undefined) return
  const currentFontSize = model.getCellStyle(SHEET_INDEX, area.row, area.column).font.sz ?? DEFAULT_FONT_SIZE
  const delta = metadata.fontSize - currentFontSize
  if (delta !== 0) model.updateRangeStyle(area, 'font.size_delta', String(delta))
}

function applyCellBorderMetadata(
  model: Model,
  area: IronCalcArea,
  type: BorderType,
  metadata: SheetBorderMetadata | undefined,
): void {
  if (!metadata) return
  model.setAreaWithBorder(area, {
    type,
    item: {
      color: normalizeSheetColorForIronCalc(metadata.color) ?? DEFAULT_FONT_COLOR,
      style: metadata.style,
    },
  })
}

function applyCellBorders(model: Model, area: IronCalcArea, metadata: SheetCellMetadata): void {
  applyCellBorderMetadata(model, area, SHEET_BORDER_TYPES.top, metadata.borderTop)
  applyCellBorderMetadata(model, area, SHEET_BORDER_TYPES.right, metadata.borderRight)
  applyCellBorderMetadata(model, area, SHEET_BORDER_TYPES.bottom, metadata.borderBottom)
  applyCellBorderMetadata(model, area, SHEET_BORDER_TYPES.left, metadata.borderLeft)
}

function applyCellMetadata({
  cell,
  metadata,
  model,
}: {
  cell: string
  metadata: SheetCellMetadata
  model: Model
}): void {
  const indexes = cellAddressToIndexes(cell)
  if (!indexes) return

  const area = {
    sheet: SHEET_INDEX,
    row: indexes.row,
    column: indexes.column,
    width: 1,
    height: 1,
  }

  applyCellStyleValue(model, area, metadata.numFmt, 'num_fmt')
  applyCellStyleValue(model, area, metadata.bold, 'font.b')
  applyCellStyleValue(model, area, metadata.italic, 'font.i')
  applyCellStyleValue(model, area, metadata.underline, 'font.u')
  applyCellStyleValue(model, area, metadata.strike, 'font.strike')
  applyCellFontSize(model, area, metadata)
  applyCellColorStyleValue(model, area, metadata.fontColor, 'font.color')
  applyCellColorStyleValue(model, area, metadata.fillColor, 'fill.fg_color')
  applyCellStyleValue(model, area, metadata.horizontalAlign, 'alignment.horizontal')
  applyCellStyleValue(model, area, metadata.verticalAlign, 'alignment.vertical')
  applyCellStyleValue(model, area, metadata.wrapText, 'alignment.wrap_text')
  applyCellBorders(model, area, metadata)
}

function applySheetSettings(model: Model, metadata: SheetMetadata): void {
  if (metadata.showGridLines !== undefined) model.setShowGridLines(SHEET_INDEX, metadata.showGridLines)
  if (metadata.frozenRows !== undefined) model.setFrozenRowsCount(SHEET_INDEX, metadata.frozenRows)
  if (metadata.frozenColumns !== undefined) model.setFrozenColumnsCount(SHEET_INDEX, metadata.frozenColumns)
}

function applySheetColumns(model: Model, metadata: SheetMetadata): void {
  for (const [columnName, column] of Object.entries(metadata.columns)) {
    if (column.width === undefined) continue
    const columnIndex = columnIndexFromName(columnName)
    if (columnIndex === null) continue
    model.setColumnsWidth(SHEET_INDEX, columnIndex, columnIndex, column.width)
  }
}

function applySheetRows(model: Model, metadata: SheetMetadata): void {
  for (const [rowName, row] of Object.entries(metadata.rows)) {
    if (row.height === undefined) continue
    const rowIndex = Number(rowName)
    if (!Number.isInteger(rowIndex) || rowIndex < 1) continue
    model.setRowsHeight(SHEET_INDEX, rowIndex, rowIndex, row.height)
  }
}

export function applySheetMetadata(model: Model, metadata: SheetMetadata): void {
  applySheetSettings(model, metadata)
  applySheetColumns(model, metadata)
  applySheetRows(model, metadata)
  for (const [cell, cellMetadata] of Object.entries(metadata.cells)) {
    applyCellMetadata({ cell, metadata: cellMetadata, model })
  }
}
