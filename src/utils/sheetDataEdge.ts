import type { Model } from '@ironcalc/workbook'
import { sheetCellFromCanvasPoint } from './sheetPointerHitTest'
import { MAX_SHEET_COLUMNS, MAX_SHEET_ROWS } from './sheetWorkbook'

export interface SheetCell {
  column: number
  row: number
}

export type SheetArrowKey = 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'ArrowUp'

/**
 * Where ⌘+arrow lands on one row or column: the end of the current block of data, else the
 * next block, else the edge of the grid.
 */
export function dataEdgeIndex(occupied: ReadonlySet<number>, from: number, step: 1 | -1, max: number): number {
  let index = from
  if (occupied.has(from) && occupied.has(from + step)) {
    while (occupied.has(index + step)) index += step
    return index
  }
  const ahead = [...occupied].filter((candidate) => (candidate - from) * step > 0)
  if (ahead.length === 0) return step === 1 ? max : 1
  return step === 1 ? Math.min(...ahead) : Math.max(...ahead)
}

export function dataEdgeCell(model: Model, cell: SheetCell, key: SheetArrowKey): SheetCell {
  const { sheet } = model.getSelectedView()
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const occupied = new Set(model.getRowsWithData(sheet, cell.column))
    return { column: cell.column, row: dataEdgeIndex(occupied, cell.row, step, MAX_SHEET_ROWS) }
  }
  const occupied = new Set(model.getColumnsWithData(sheet, cell.row))
  return { row: cell.row, column: dataEdgeIndex(occupied, cell.column, step, MAX_SHEET_COLUMNS) }
}

/** The corner that moves while extending a selection: the one opposite the active cell. */
export function selectionFocusCell(model: Model): SheetCell {
  const { column, range: [startRow, startColumn, endRow, endColumn], row } = model.getSelectedView()
  return {
    column: column === startColumn ? endColumn : startColumn,
    row: row === startRow ? endRow : startRow,
  }
}

/** Selects from the active cell, which stays where it is, to `focus`. */
export function extendSelectionTo(model: Model, focus: SheetCell): void {
  const { column, row } = model.getSelectedView()
  model.setSelectedRange(
    Math.min(row, focus.row),
    Math.min(column, focus.column),
    Math.max(row, focus.row),
    Math.max(column, focus.column),
  )
}

function firstVisibleIndexFor(target: number, first: number, last: number): number {
  if (target < first) return target
  return target < last ? first : Math.max(1, target - (last - first) + 1)
}

/** Scrolls only as far as needed to show the cell. */
export function scrollSheetToCell(model: Model, cell: SheetCell, canvas: HTMLElement | null): void {
  const view = model.getSelectedView()
  const lastVisible = canvas
    ? sheetCellFromCanvasPoint(model, view.sheet, canvas.clientWidth, canvas.clientHeight)
    : null
  model.setTopLeftVisibleCell(
    firstVisibleIndexFor(cell.row, view.top_row, lastVisible?.row ?? view.top_row + 1),
    firstVisibleIndexFor(cell.column, view.left_column, lastVisible?.column ?? view.left_column + 1),
  )
}
