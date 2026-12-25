import type { Model } from '@ironcalc/workbook'
import {
  mergeSheetDocument,
  parseCsvRows,
  parseCsvRowsWithSource,
  serializeCsvRowsPreservingParsedSourceRows,
  serializeCsvRowsReplacingParsedSourceRows,
  splitSheetDocument,
  type ParsedCsvRows,
} from './sheetCsv'
import {
  isSheetMetadataEmpty,
  mergeSheetMetadata,
  metadataCellAddress,
  parseSheetMetadata,
} from './sheetMetadata'
import { parseSheetMarkdownCell } from './sheetMarkdownCell'
import type { SheetExternalFormulaInput } from './sheetExternalFormulaWorker'
import {
  combinedBounds,
  DEFAULT_SERIALIZATION_SCAN_COLUMNS,
  DEFAULT_SERIALIZATION_SCAN_ROWS,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  SHEET_INDEX,
  type SheetBodyDirtyRows,
  type SheetContentBuildOptions,
  type SheetContentSummary,
  type UsedArea,
  type UsedBounds,
  type UsedCell,
} from './sheetWorkbookShared'
import { extractSheetMetadata } from './sheetWorkbookMetadataExtract'

export {
  boundedSheetIndex,
  DEFAULT_COLUMN_WIDTH,
  DEFAULT_FONT_COLOR,
  DEFAULT_FONT_SIZE,
  DEFAULT_FROZEN_COLUMNS,
  DEFAULT_FROZEN_ROWS,
  DEFAULT_ROW_HEIGHT,
  DEFAULT_SERIALIZATION_SCAN_COLUMNS,
  DEFAULT_SERIALIZATION_SCAN_ROWS,
  DEFAULT_SHOW_GRID_LINES,
  DEFAULT_VERTICAL_ALIGN,
  MAX_EXTERNAL_FORMULA_DEPTH,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  SELECTED_METADATA_CELL_LIMIT,
  SHEET_INDEX,
  type SheetBodyDirtyRows,
  type SheetContentBuildOptions,
  type SheetContentSummary,
  type SheetExternalFormulaContext,
  type SheetWorkbookBuild,
  type UsedBounds,
} from './sheetWorkbookShared'
export {
  resolveExternalSheetDependencyEntries,
  resolveExternalSheetEntriesForFormula,
  sheetExternalFormulaWorkerSignature,
  sheetHasExternalFormulaReferences,
  sheetHasExternalFrontmatterReferences,
  sheetHasExternalLineReferences,
} from './sheetWorkbookEntryResolution'
export { sheetExternalFormulaContext } from './sheetWorkbookExternalContext'
export { buildWorkbook, resolveExternalFormulaInput } from './sheetWorkbookBuild'

export function summarizeSheetContent(content: string): SheetContentSummary {
  const parts = splitSheetDocument(content)
  const rows = parseCsvRows(parts.body.trimEnd())
  return {
    columnCount: rows.reduce((max, row) => Math.max(max, row.length), 0),
    hasMetadata: !isSheetMetadataEmpty(parseSheetMetadata(parts.frontmatter)),
    rowCount: rows.length,
  }
}

function sheetContentBoundsFromRows({ rows }: { rows: string[][] }): UsedBounds {
  return {
    columnCount: rows.reduce((max, row) => Math.max(max, row.length), 0),
    rowCount: rows.length,
  }
}

interface UsedAreaAccumulator {
  cells: Map<string, UsedCell>
  columnCount: number
  rowCount: number
}

interface UsedAreaScanLimits {
  maxColumns: number
  maxRows: number
}

function emptyUsedAreaAccumulator(): UsedAreaAccumulator {
  return { cells: new Map(), columnCount: 0, rowCount: 0 }
}

function addUsedAreaCell(accumulator: UsedAreaAccumulator, cell: UsedCell): void {
  accumulator.rowCount = Math.max(accumulator.rowCount, cell.row)
  accumulator.columnCount = Math.max(accumulator.columnCount, cell.column)
  accumulator.cells.set(metadataCellAddress(cell.row, cell.column), cell)
}

function usedAreaFromAccumulator(accumulator: UsedAreaAccumulator): UsedArea {
  return {
    cells: Array.from(accumulator.cells.values()),
    rowCount: accumulator.rowCount,
    columnCount: accumulator.columnCount,
  }
}

function addUsedRowCells(model: Model, row: number, maxColumns: number, accumulator: UsedAreaAccumulator): void {
  for (const column of model.getColumnsWithData(SHEET_INDEX, row)) {
    if (column <= 0 || column > maxColumns) continue
    addUsedAreaCell(accumulator, { row, column })
  }
}

function addUsedColumnCells(model: Model, column: number, maxRows: number, accumulator: UsedAreaAccumulator): void {
  for (const row of model.getRowsWithData(SHEET_INDEX, column)) {
    if (row <= 0 || row > maxRows) continue
    addUsedAreaCell(accumulator, { row, column })
  }
}

function scanUsedAreaByRows(model: Model, limits: UsedAreaScanLimits): UsedArea {
  const accumulator = emptyUsedAreaAccumulator()
  for (let row = 1; row <= limits.maxRows; row += 1) {
    addUsedRowCells(model, row, limits.maxColumns, accumulator)
  }
  return usedAreaFromAccumulator(accumulator)
}

function scanUsedAreaByColumns(model: Model, limits: UsedAreaScanLimits): UsedArea {
  const accumulator = emptyUsedAreaAccumulator()
  for (let column = 1; column <= limits.maxColumns; column += 1) {
    addUsedColumnCells(model, column, limits.maxRows, accumulator)
  }
  return usedAreaFromAccumulator(accumulator)
}

function workbookUsedArea(
  model: Model,
  scanBounds: UsedBounds = {
    rowCount: DEFAULT_SERIALIZATION_SCAN_ROWS,
    columnCount: DEFAULT_SERIALIZATION_SCAN_COLUMNS,
  },
): UsedArea {
  const limits = {
    maxRows: Math.max(1, Math.min(scanBounds.rowCount, MAX_SHEET_ROWS)),
    maxColumns: Math.max(1, Math.min(scanBounds.columnCount, MAX_SHEET_COLUMNS)),
  }
  return limits.maxRows <= limits.maxColumns
    ? scanUsedAreaByRows(model, limits)
    : scanUsedAreaByColumns(model, limits)
}

function workbookUsedAreaForRows(model: Model, dirtyRows: Set<number>): UsedArea {
  const accumulator = emptyUsedAreaAccumulator()
  for (const row of dirtyRows) {
    if (row < 1 || row > MAX_SHEET_ROWS) continue
    addUsedRowCells(model, row, MAX_SHEET_COLUMNS, accumulator)
  }
  return usedAreaFromAccumulator(accumulator)
}

function workbookUsedAreaForSheetSave(model: Model, sourceBounds: UsedBounds, dirtyRows: SheetBodyDirtyRows): UsedArea {
  if (dirtyRows === null) return { cells: [], rowCount: 0, columnCount: 0 }
  if (dirtyRows instanceof Set) return workbookUsedAreaForRows(model, dirtyRows)
  return workbookUsedArea(model, combinedBounds(
    sourceBounds,
    { rowCount: DEFAULT_SERIALIZATION_SCAN_ROWS, columnCount: DEFAULT_SERIALIZATION_SCAN_COLUMNS },
  ))
}

function workbookUsedBounds(model: Model): UsedBounds {
  return workbookUsedArea(model)
}

function serializeWorkbookCell(
  model: Model,
  row: number,
  column: number,
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>,
): string {
  const content = model.getCellContent(SHEET_INDEX, row, column)
  const externalFormula = externalFormulaInputs?.get(metadataCellAddress(row, column))
  if (externalFormula && content === externalFormula.evaluated) return externalFormula.source
  return parseSheetMarkdownCell(content).value
}

function serializeWorkbookRows(
  model: Model,
  bounds: UsedBounds = workbookUsedBounds(model),
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>,
): string[][] {
  const { rowCount, columnCount } = bounds
  const rows: string[][] = []

  for (let row = 1; row <= rowCount; row += 1) {
    const cells: string[] = []
    for (let column = 1; column <= columnCount; column += 1) {
      cells.push(serializeWorkbookCell(model, row, column, externalFormulaInputs))
    }
    rows.push(cells)
  }

  return rows
}

function serializeWorkbookRow(
  model: Model,
  row: number,
  columnCount: number,
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>,
): string[] {
  return Array.from({ length: columnCount }, (_, columnIndex) => (
    serializeWorkbookCell(model, row, columnIndex + 1, externalFormulaInputs)
  ))
}

function serializeWorkbookDirtyRows(
  model: Model,
  dirtyRows: Set<number>,
  columnCount: number,
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>,
): Map<number, string[]> {
  const rows = new Map<number, string[]>()
  for (const row of dirtyRows) {
    if (row < 1 || row > MAX_SHEET_ROWS) continue
    rows.set(row - 1, serializeWorkbookRow(model, row, columnCount, externalFormulaInputs))
  }
  return rows
}

function serializeSourceRows(source: ParsedCsvRows): string {
  return source.rawRows.map((row, index) => `${row}${source.rowTerminators[index] ?? ''}`).join('')
}

function serializeSheetBody({
  bounds,
  dirtyRows,
  externalFormulaInputs,
  model,
  source,
}: {
  bounds: UsedBounds
  dirtyRows: SheetBodyDirtyRows
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>
  model: Model
  source: ParsedCsvRows
}): string {
  if (dirtyRows === null) return serializeSourceRows(source)
  if (dirtyRows instanceof Set) {
    return serializeCsvRowsReplacingParsedSourceRows(
      source,
      serializeWorkbookDirtyRows(model, dirtyRows, bounds.columnCount, externalFormulaInputs),
    )
  }

  return serializeCsvRowsPreservingParsedSourceRows(
    serializeWorkbookRows(model, bounds, externalFormulaInputs),
    source,
  )
}

export function buildSheetContent(
  content: string,
  model: Model,
  externalFormulaInputs?: Map<string, SheetExternalFormulaInput>,
  options: SheetContentBuildOptions = {},
): string {
  const { body, frontmatter } = splitSheetDocument(content)
  const sourceRows = parseCsvRowsWithSource(body)
  const previousMetadata = parseSheetMetadata(frontmatter)
  const sourceBounds = sheetContentBoundsFromRows({ rows: sourceRows.rows })
  const bodyRows = options.bodyRows === undefined ? 'all' : options.bodyRows
  const usedArea = workbookUsedAreaForSheetSave(model, sourceBounds, bodyRows)
  const serializedBounds = combinedBounds(sourceBounds, usedArea)
  const frontmatterWithMetadata = mergeSheetMetadata(
    frontmatter,
    extractSheetMetadata(model, previousMetadata, usedArea),
  )
  return mergeSheetDocument(
    frontmatterWithMetadata,
    serializeSheetBody({
      bounds: serializedBounds,
      dirtyRows: bodyRows,
      externalFormulaInputs,
      model,
      source: sourceRows,
    }),
  )
}
