import type { Model } from '@ironcalc/workbook'
import type { VaultEntry } from '../types'
import type { SheetExternalFormulaInput } from './sheetExternalFormulaWorker'
import { sheetCellContainsPlainWikilink } from './sheetWikilinks'

export const SHEET_INDEX = 0
export const DEFAULT_SERIALIZATION_SCAN_ROWS = 1000
export const DEFAULT_SERIALIZATION_SCAN_COLUMNS = 200
export const MAX_SHEET_ROWS = 1048576
export const MAX_SHEET_COLUMNS = 16384
export const DEFAULT_COLUMN_WIDTH = 125
export const DEFAULT_ROW_HEIGHT = 28
export const DEFAULT_FONT_SIZE = 13
export const DEFAULT_FONT_COLOR = '#000000'
export const DEFAULT_VERTICAL_ALIGN = 'bottom'
export const DEFAULT_SHOW_GRID_LINES = true
export const DEFAULT_FROZEN_ROWS = 0
export const DEFAULT_FROZEN_COLUMNS = 0
export const SELECTED_METADATA_CELL_LIMIT = 5000
export const MAX_EXTERNAL_FORMULA_DEPTH = 4

export interface UsedBounds {
  rowCount: number
  columnCount: number
}

export interface UsedCell {
  row: number
  column: number
}

export interface UsedArea extends UsedBounds {
  cells: UsedCell[]
}

export type SheetBodyDirtyRows = Set<number> | 'all' | null

export interface SheetContentBuildOptions {
  bodyRows?: SheetBodyDirtyRows
}

export interface SheetContentSummary {
  columnCount: number
  hasMetadata: boolean
  rowCount: number
}

export interface SheetExternalWorkbookCache {
  buildsByPath: Map<string, SheetWorkbookBuild>
  ownedModels: Set<Model>
}

export interface SheetExternalFormulaContext {
  contentsByPath: Map<string, string>
  currentPath: string
  depth: number
  entries: VaultEntry[]
  entryResolutionCache: Map<string, VaultEntry | null>
  resolvingPaths: Set<string>
  sourceEntry?: VaultEntry | null
  workbookCache?: SheetExternalWorkbookCache
}

export interface SheetWorkbookBuild {
  externalFormulaInputs: Map<string, SheetExternalFormulaInput>
  model: Model
}

export interface SheetExternalFormulaCacheRun {
  context: SheetExternalFormulaContext
  dispose: () => void
}

export function sheetCellContainsWikilink({ value }: { value: string }): boolean {
  return sheetCellContainsPlainWikilink(value)
}

export function boundedSheetIndex(value: number, max: number): number {
  if (!Number.isFinite(value) || value < 1) return 0
  return Math.min(Math.floor(value), max)
}

export function combinedBounds(left: UsedBounds, right: UsedBounds): UsedBounds {
  return {
    rowCount: Math.max(left.rowCount, right.rowCount),
    columnCount: Math.max(left.columnCount, right.columnCount),
  }
}
