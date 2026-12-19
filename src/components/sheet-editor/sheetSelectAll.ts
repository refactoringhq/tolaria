import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import type { Model } from '@ironcalc/workbook'
import { hasCommandModifier } from '../../utils/commandModifier'
import { DEFAULT_SERIALIZATION_SCAN_COLUMNS, SHEET_INDEX } from '../../utils/sheetWorkbook'
import { isSheetCellKeyboardTarget } from './sheetEditorKeyboardFocus'
import type { SheetWorkbookState } from './sheetEditorTypes'

interface SheetSelectAllOptions {
  captureSheetKeyboard: () => void
  refreshWorkbook: () => void
  scheduleSelectionChromePatch: () => void
  workbookRef: { current: SheetWorkbookState | null }
}

function isSelectAllShortcut(event: ReactKeyboardEvent<HTMLDivElement>): boolean {
  return hasCommandModifier(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'a'
}

function largestRow(rows: Int32Array, currentLargest: number): number {
  return rows.reduce((largest, row) => Math.max(largest, row), currentLargest)
}

export function sheetDataExtent(model: Model): { rows: number; columns: number } {
  let rows = 0
  let columns = 0
  for (let column = 1; column <= DEFAULT_SERIALIZATION_SCAN_COLUMNS; column += 1) {
    const dataRows = model.getRowsWithData(SHEET_INDEX, column)
    if (dataRows.length === 0) continue
    rows = largestRow(dataRows, rows)
    columns = column
  }
  return { rows, columns }
}

function selectSheetData(current: SheetWorkbookState, options: SheetSelectAllOptions): void {
  const { rows, columns } = sheetDataExtent(current.model)
  current.model.setSelectedRange(1, 1, Math.max(rows, 1), Math.max(columns, 1))
  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
}

// IronCalc swallows Cmd/Ctrl+A without selecting anything, so the sheet selects its data itself (TOL-495).
export function handleSheetSelectAll(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: SheetSelectAllOptions,
): boolean {
  if (!isSelectAllShortcut(event)) return false
  if (!isSheetCellKeyboardTarget(sheetElement, event.target)) return false

  event.preventDefault()
  event.stopPropagation()
  event.nativeEvent.stopImmediatePropagation()
  options.captureSheetKeyboard()
  const current = options.workbookRef.current
  if (current) selectSheetData(current, options)
  return true
}
