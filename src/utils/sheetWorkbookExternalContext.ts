import type { Model } from '@ironcalc/workbook'
import type { VaultEntry } from '../types'
import type { SheetExternalFormulaInput } from './sheetExternalFormulaWorker'
import { metadataCellAddress } from './sheetMetadata'
import {
  SHEET_INDEX,
  type SheetExternalFormulaCacheRun,
  type SheetExternalFormulaContext,
  type SheetExternalWorkbookCache,
} from './sheetWorkbookShared'

const SHEET_EXTERNAL_FORMULA_CONTENT_BRIDGE = Symbol('sheetExternalFormulaContentBridge')

type SheetExternalFormulaContentBridgeState = {
  [SHEET_EXTERNAL_FORMULA_CONTENT_BRIDGE]?: Model['getCellContent']
}

export function sheetExternalFormulaContext(options: {
  contentsByPath: Map<string, string>
  currentPath: string
  entries: VaultEntry[]
  sourceEntry?: VaultEntry | null
}): SheetExternalFormulaContext {
  return {
    contentsByPath: options.contentsByPath,
    currentPath: options.currentPath,
    depth: 0,
    entries: options.entries,
    entryResolutionCache: new Map(),
    resolvingPaths: new Set([options.currentPath]),
    sourceEntry: options.sourceEntry,
  }
}

export function sheetExternalFormulaNestedContext(
  context: SheetExternalFormulaContext,
  entry: VaultEntry,
): SheetExternalFormulaContext {
  return {
    ...context,
    currentPath: entry.path,
    depth: context.depth + 1,
    resolvingPaths: new Set([...context.resolvingPaths, entry.path]),
    sourceEntry: entry,
  }
}

export function withExternalWorkbookCache(context: SheetExternalFormulaContext): SheetExternalFormulaCacheRun {
  if (context.workbookCache) return { context, dispose: () => undefined }

  const workbookCache: SheetExternalWorkbookCache = {
    buildsByPath: new Map(),
    ownedModels: new Set(),
  }

  return {
    context: { ...context, workbookCache },
    dispose: () => {
      for (const model of workbookCache.ownedModels) model.free()
      workbookCache.ownedModels.clear()
      workbookCache.buildsByPath.clear()
    },
  }
}

function userFacingExternalCellContent(
  rawContent: string,
  row: number,
  column: number,
  externalFormulaInputs: Map<string, SheetExternalFormulaInput>,
): string {
  const externalFormula = externalFormulaInputs.get(metadataCellAddress(row, column))
  return externalFormula && rawContent === externalFormula.evaluated
    ? externalFormula.source
    : rawContent
}

export function bridgeExternalFormulaCellContent(
  model: Model,
  externalFormulaInputs: Map<string, SheetExternalFormulaInput>,
): void {
  const bridgedModel = model as Model & SheetExternalFormulaContentBridgeState
  if (Reflect.get(bridgedModel, SHEET_EXTERNAL_FORMULA_CONTENT_BRIDGE)) return

  const rawGetCellContent = model.getCellContent.bind(model)
  const bridgedGetCellContent: Model['getCellContent'] = (sheet, row, column) => {
    const rawContent = rawGetCellContent(sheet, row, column)
    if (sheet !== SHEET_INDEX) return rawContent
    return userFacingExternalCellContent(rawContent, row, column, externalFormulaInputs)
  }

  Reflect.set(bridgedModel, SHEET_EXTERNAL_FORMULA_CONTENT_BRIDGE, rawGetCellContent)
  try {
    Object.defineProperty(bridgedModel, 'getCellContent', {
      configurable: true,
      value: bridgedGetCellContent,
    })
  } catch {
    bridgedModel.getCellContent = bridgedGetCellContent
  }
}
