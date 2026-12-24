import { Model } from '@ironcalc/workbook'
import type { VaultEntry } from '../types'
import { parseCsvRows, splitSheetDocument } from './sheetCsv'
import {
  cellAddressToIndexes,
  emptySheetMetadata,
  metadataCellAddress,
  parseSheetMetadata,
  type SheetMetadata,
} from './sheetMetadata'
import { parseSheetMarkdownCell } from './sheetMarkdownCell'
import {
  isExternalFormulaInput,
  SHEET_EXTERNAL_CELL_REFERENCE_PATTERN,
  SHEET_EXTERNAL_FRONTMATTER_REFERENCE_PATTERN,
  SHEET_EXTERNAL_LINE_REFERENCE_PATTERN,
  parseSheetExternalFrontmatterReference,
  type SheetExternalCellReference,
} from './sheetExternalReferences'
import type { SheetExternalFormulaInput } from './sheetExternalFormulaWorker'
import {
  applySheetWikilinkStyle,
  bridgeSheetWikilinkFormattedValues,
  sheetWikilinkCanvasColor,
  sheetWikilinkFormattedValueKey,
} from './sheetWikilinkModelBridge'
import { sheetWikilinkDisplayValue } from './sheetWikilinks'
import { notePathsMatch } from './notePathIdentity'
import { wikilinkTarget } from './wikilink'
import {
  MAX_EXTERNAL_FORMULA_DEPTH,
  SHEET_INDEX,
  sheetCellContainsWikilink,
  type SheetExternalFormulaCacheRun,
  type SheetExternalFormulaContext,
  type SheetWorkbookBuild,
} from './sheetWorkbookShared'
import { resolveSheetEntry } from './sheetWorkbookEntryResolution'
import {
  localSheetCellReference,
  normalizedNumericFormulaLiteral,
  resolveExternalFrontmatterReference,
  resolveExternalLineReference,
  textFormulaLiteral,
} from './sheetWorkbookReferenceLiterals'
import {
  bridgeExternalFormulaCellContent,
  sheetExternalFormulaNestedContext,
  withExternalWorkbookCache,
} from './sheetWorkbookExternalContext'
import { applySheetMetadata } from './sheetWorkbookMetadataApply'

const EMPTY_VAULT_ENTRIES: VaultEntry[] = []

interface WorkbookCellBuildInput {
  address: string
  column: number
  row: number
  value: string
}

interface WorkbookCellBuildState {
  entries: VaultEntry[]
  externalFormulaCacheRun: SheetExternalFormulaCacheRun | null
  externalFormulaInputs: Map<string, SheetExternalFormulaInput>
  markdownMetadata: SheetMetadata
  model: Model
  nativeExternalFormulaInputs?: Map<string, SheetExternalFormulaInput> | null
  sourceEntry?: VaultEntry | null
  wikilinkFormattedValues: Map<string, string>
}

export function parseSheetRows({ content }: { content: string }): string[][] {
  return parseCsvRows(splitSheetDocument(content).body.trimEnd())
}

function externalCellFormulaLiteral({
  column,
  model,
  row,
}: {
  column: number
  model: Model
  row: number
}): string {
  const rawContent = model.getCellContent(SHEET_INDEX, row, column)
  if (!rawContent.trimStart().startsWith('=')) {
    return normalizedNumericFormulaLiteral({ value: rawContent }) ?? textFormulaLiteral({ value: rawContent })
  }

  const formattedValue = model.getFormattedCellValue(SHEET_INDEX, row, column)
  return normalizedNumericFormulaLiteral({ value: formattedValue }) ?? textFormulaLiteral({ value: formattedValue })
}

function externalWorkbookBuild(
  entry: VaultEntry,
  content: string,
  context: SheetExternalFormulaContext,
): { build: SheetWorkbookBuild; cached: boolean } {
  const cached = context.workbookCache?.buildsByPath.get(entry.path)
  if (cached) return { build: cached, cached: true }

  const build = buildWorkbook(content, entry.path, sheetExternalFormulaNestedContext(context, entry))
  if (!context.workbookCache) return { build, cached: false }

  context.workbookCache.buildsByPath.set(entry.path, build)
  context.workbookCache.ownedModels.add(build.model)
  return { build, cached: true }
}

function resolveExternalCellReference(
  reference: SheetExternalCellReference,
  context: SheetExternalFormulaContext,
): string | null {
  const entry = resolveSheetEntry(
    context.entries,
    reference.target,
    context.sourceEntry,
    context.entryResolutionCache,
  )
  if (!entry) return null
  if (notePathsMatch(entry.path, context.currentPath)) return null
  if (context.resolvingPaths.has(entry.path) || context.depth > MAX_EXTERNAL_FORMULA_DEPTH) return null

  const content = context.contentsByPath.get(entry.path)
  if (content === undefined) return null

  const cell = cellAddressToIndexes(reference.address)
  if (!cell) return null

  const nested = externalWorkbookBuild(entry, content, context)
  try {
    return externalCellFormulaLiteral({ column: cell.column, model: nested.build.model, row: cell.row })
  } finally {
    if (!nested.cached) nested.build.model.free()
  }
}

function replacementForExternalFormulaReference({
  cacheRun,
  columnAbsolute,
  match,
  rawColumn,
  rawRow,
  rawTarget,
  rowAbsolute,
}: {
  cacheRun: SheetExternalFormulaCacheRun
  columnAbsolute: string
  match: string
  rawColumn: string
  rawRow: string
  rawTarget: string
  rowAbsolute: string
}): { replacement: string; resolved: boolean } {
  const address = cellAddressToIndexes(`${rawColumn}${rawRow}`)
  const target = wikilinkTarget(`[[${rawTarget}]]`)
  if (!address) return { replacement: match, resolved: false }

  const entry = resolveSheetEntry(
    cacheRun.context.entries,
    target,
    cacheRun.context.sourceEntry,
    cacheRun.context.entryResolutionCache,
  )
  if (entry && notePathsMatch(entry.path, cacheRun.context.currentPath)) {
    return {
      replacement: localSheetCellReference(columnAbsolute, rawColumn, rowAbsolute, rawRow),
      resolved: true,
    }
  }

  const literal = resolveExternalCellReference(
    { address: metadataCellAddress(address.row, address.column), target },
    cacheRun.context,
  )
  return literal === null
    ? { replacement: match, resolved: false }
    : { replacement: literal, resolved: true }
}

export function resolveExternalFormulaInput(
  value: string,
  context?: SheetExternalFormulaContext,
): SheetExternalFormulaInput | null {
  if (!context || !isExternalFormulaInput(value)) return null

  const cacheRun = withExternalWorkbookCache(context)
  let unresolved = false
  try {
    let evaluated = value.replace(SHEET_EXTERNAL_CELL_REFERENCE_PATTERN, (match, rawTarget, columnAbsolute, rawColumn, rowAbsolute, row) => {
      const { replacement, resolved } = replacementForExternalFormulaReference({
        cacheRun,
        columnAbsolute,
        match,
        rawColumn,
        rawRow: row,
        rawTarget,
        rowAbsolute,
      })
      unresolved = unresolved || !resolved
      return replacement
    })

    evaluated = evaluated.replace(SHEET_EXTERNAL_LINE_REFERENCE_PATTERN, (_match, rawTarget, rawLine) => (
      resolveExternalLineReference({
        line: Number.parseInt(rawLine, 10),
        target: wikilinkTarget(`[[${rawTarget}]]`),
      }, cacheRun.context)
    ))

    evaluated = evaluated.replace(SHEET_EXTERNAL_FRONTMATTER_REFERENCE_PATTERN, (match, rawTarget, propertyPath) => {
      const reference = parseSheetExternalFrontmatterReference({ propertyPath, rawTarget })
      if (!reference) return match
      return resolveExternalFrontmatterReference(reference, cacheRun.context)
    })

    if (unresolved || evaluated === value) return null
    return { evaluated, source: value }
  } finally {
    cacheRun.dispose()
  }
}

function workbookNameFromPath({ path }: { path: string }): string {
  const filename = path.split(/[\\/]/).at(-1) ?? 'Tolaria Sheet'
  return filename.replace(/\.md$/i, '') || 'Tolaria Sheet'
}

function workbookCellBuildInput({
  columnIndex,
  rowIndex,
  value,
}: {
  columnIndex: number
  rowIndex: number
  value: string
}): WorkbookCellBuildInput {
  return {
    address: metadataCellAddress(rowIndex + 1, columnIndex + 1),
    column: columnIndex + 1,
    row: rowIndex + 1,
    value,
  }
}

function workbookCellExternalFormula(
  markdownValue: string,
  address: string,
  state: WorkbookCellBuildState,
): SheetExternalFormulaInput | null {
  const nativeExternalFormula = state.nativeExternalFormulaInputs?.get(address)
  return nativeExternalFormula?.source === markdownValue
    ? nativeExternalFormula
    : resolveExternalFormulaInput(markdownValue, state.externalFormulaCacheRun?.context)
}

function applyWorkbookCellWikilink(
  markdownValue: string,
  cell: WorkbookCellBuildInput,
  state: WorkbookCellBuildState,
): void {
  if (!sheetCellContainsWikilink({ value: markdownValue })) return

  state.wikilinkFormattedValues.set(
    sheetWikilinkFormattedValueKey(SHEET_INDEX, cell.row, cell.column),
    sheetWikilinkDisplayValue(markdownValue, state.entries, state.sourceEntry),
  )
  applySheetWikilinkStyle(state.model, {
    sheet: SHEET_INDEX,
    row: cell.row,
    column: cell.column,
    width: 1,
    height: 1,
  }, sheetWikilinkCanvasColor(markdownValue, state.entries, state.sourceEntry))
}

function applyWorkbookCell(cell: WorkbookCellBuildInput, state: WorkbookCellBuildState): void {
  const markdownCell = parseSheetMarkdownCell(cell.value)
  const externalFormula = workbookCellExternalFormula(markdownCell.value, cell.address, state)
  const modelInput = externalFormula?.evaluated ?? markdownCell.value
  if (markdownCell.value !== '') {
    state.model.setUserInput(SHEET_INDEX, cell.row, cell.column, modelInput)
  }
  if (externalFormula) {
    state.externalFormulaInputs.set(cell.address, externalFormula)
  }
  applyWorkbookCellWikilink(markdownCell.value, cell, state)
  if (Object.keys(markdownCell.metadata).length > 0) {
    state.markdownMetadata.cells[cell.address] = markdownCell.metadata
  }
}

function applyWorkbookRows({ rows, state }: { rows: string[][]; state: WorkbookCellBuildState }): void {
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex] ?? []
    for (let columnIndex = 0; columnIndex < row.length; columnIndex += 1) {
      applyWorkbookCell(workbookCellBuildInput({
        columnIndex,
        rowIndex,
        value: row[columnIndex] ?? '',
      }), state)
    }
  }
}

export function buildWorkbook(
  content: string,
  path: string,
  externalFormulaContext?: SheetExternalFormulaContext,
  nativeExternalFormulaInputs?: Map<string, SheetExternalFormulaInput> | null,
): SheetWorkbookBuild {
  const rows = parseSheetRows({ content })
  const metadata = parseSheetMetadata(splitSheetDocument(content).frontmatter)
  const externalFormulaCacheRun = externalFormulaContext ? withExternalWorkbookCache(externalFormulaContext) : null
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const model = new Model(workbookNameFromPath({ path }), 'en', timezone)
  const state: WorkbookCellBuildState = {
    entries: externalFormulaContext?.entries ?? EMPTY_VAULT_ENTRIES,
    externalFormulaCacheRun,
    externalFormulaInputs: new Map(),
    markdownMetadata: emptySheetMetadata(),
    model,
    nativeExternalFormulaInputs,
    sourceEntry: externalFormulaContext?.sourceEntry,
    wikilinkFormattedValues: new Map(),
  }

  model.pauseEvaluation()
  try {
    applyWorkbookRows({ rows, state })
    applySheetMetadata(model, state.markdownMetadata)
    applySheetMetadata(model, metadata)
  } finally {
    model.resumeEvaluation()
    externalFormulaCacheRun?.dispose()
  }

  model.evaluate()
  model.setSelectedSheet(SHEET_INDEX)
  bridgeExternalFormulaCellContent(model, state.externalFormulaInputs)
  bridgeSheetWikilinkFormattedValues({
    entries: state.entries,
    formattedValues: state.wikilinkFormattedValues,
    model,
    sheetIndex: SHEET_INDEX,
    sourceEntry: state.sourceEntry,
  })
  return { externalFormulaInputs: state.externalFormulaInputs, model }
}
