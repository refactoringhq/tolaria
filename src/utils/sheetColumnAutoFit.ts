import type { Model } from '@ironcalc/workbook'
import {
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_FONT_SIZE,
  DEFAULT_SERIALIZATION_SCAN_COLUMNS,
  DEFAULT_SERIALIZATION_SCAN_ROWS,
  SHEET_INDEX,
} from './sheetWorkbookShared'

/** Same horizontal padding IronCalc draws around cell text (4px per side). */
export const SHEET_AUTO_FIT_PADDING = 8
export const SHEET_AUTO_FIT_MIN_WIDTH = 40
export const SHEET_AUTO_FIT_MAX_WIDTH = 480

/** The font family IronCalc paints cell text with on its canvas. */
const SHEET_CELL_FONT_FAMILY = 'Inter, "Adjusted Arial Fallback", sans-serif'

export type SheetTextMeasurer = (text: string, font: string) => number

export type SheetAutoFitModel = Pick<
  Model,
  'getCellStyle' | 'getColumnWidth' | 'getFormattedCellValue' | 'getRowsWithData' | 'setColumnsWidth'
>

const autoFittedWidthsByModel = new WeakMap<SheetAutoFitModel, Map<number, number>>()

export function canvasSheetTextMeasurer(): SheetTextMeasurer | null {
  if (typeof OffscreenCanvas === 'undefined') return null
  try {
    const context = new OffscreenCanvas(1, 1).getContext('2d')
    if (!context) return null
    return (text, font) => {
      context.font = font
      return context.measureText(text).width
    }
  } catch {
    return null
  }
}

function cellFont(model: SheetAutoFitModel, row: number, column: number): string {
  const { font } = model.getCellStyle(SHEET_INDEX, row, column)
  const italic = font.i ? 'italic ' : ''
  const weight = font.b ? 'bold' : '400'
  return `${italic}${weight} ${font.sz ?? DEFAULT_FONT_SIZE}px ${SHEET_CELL_FONT_FAMILY}`
}

function cellTextWidth(model: SheetAutoFitModel, row: number, column: number, measure: SheetTextMeasurer): number {
  const value = model.getFormattedCellValue(SHEET_INDEX, row, column)
  if (value === '') return 0
  const font = cellFont(model, row, column)
  return Math.max(...value.split('\n').map((line) => measure(line, font)))
}

function columnContentWidth(model: SheetAutoFitModel, column: number, measure: SheetTextMeasurer): number {
  let width = 0
  for (const row of model.getRowsWithData(SHEET_INDEX, column)) {
    if (row > DEFAULT_SERIALIZATION_SCAN_ROWS) continue
    width = Math.max(width, cellTextWidth(model, row, column, measure))
  }
  return width
}

function fittedColumnWidth(contentWidth: number): number {
  const width = Math.ceil(contentWidth) + SHEET_AUTO_FIT_PADDING
  return Math.min(SHEET_AUTO_FIT_MAX_WIDTH, Math.max(SHEET_AUTO_FIT_MIN_WIDTH, width))
}

/**
 * Fits every column that has no saved width to its cell content. Saved widths
 * (anything other than the default) are the user's choice and stay untouched.
 */
export function autoFitSheetColumns(
  model: SheetAutoFitModel,
  measure: SheetTextMeasurer | null = canvasSheetTextMeasurer(),
): void {
  if (!measure) return
  const fitted = new Map<number, number>()
  for (let column = 1; column <= DEFAULT_SERIALIZATION_SCAN_COLUMNS; column += 1) {
    if (model.getColumnWidth(SHEET_INDEX, column) !== DEFAULT_COLUMN_WIDTH) continue
    const contentWidth = columnContentWidth(model, column, measure)
    if (contentWidth === 0) continue
    const width = fittedColumnWidth(contentWidth)
    model.setColumnsWidth(SHEET_INDEX, column, column, width)
    fitted.set(column, width)
  }
  autoFittedWidthsByModel.set(model, fitted)
}

/** True when the column still has the width the auto-fit gave it (not a user change). */
export function isAutoFittedSheetColumnWidth(model: SheetAutoFitModel, column: number, width: number): boolean {
  return autoFittedWidthsByModel.get(model)?.get(column) === width
}
