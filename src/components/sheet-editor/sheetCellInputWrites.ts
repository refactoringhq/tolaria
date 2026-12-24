import type { MutableRefObject } from 'react'
import { metadataCellAddress } from '../../utils/sheetMetadata'
import { resolveExternalFormulaInput, SHEET_INDEX, type SheetExternalFormulaContext } from '../../utils/sheetWorkbook'
import type { SheetWorkbookState } from './sheetEditorTypes'

export interface SheetCellInputResult {
  applied: boolean
  pendingLoads: Promise<unknown>[]
}

export type BuildLiveExternalFormulaContext = (input: string) => {
  context?: SheetExternalFormulaContext
  pendingLoads: Promise<unknown>[]
}

type ExternalFormulaCellWrite = {
  buildLiveExternalFormulaContext: BuildLiveExternalFormulaContext
  column: number
  current: SheetWorkbookState
  input: string
  row: number
}

export function writeExternalFormulaInput({
  buildLiveExternalFormulaContext,
  column,
  current,
  input,
  row,
}: ExternalFormulaCellWrite): SheetCellInputResult {
  const address = metadataCellAddress(row, column)
  const { context, pendingLoads } = buildLiveExternalFormulaContext(input)
  const externalFormula = resolveExternalFormulaInput(input, context)
  if (!externalFormula) {
    if (pendingLoads.length === 0) return { applied: false, pendingLoads }
    current.model.setUserInput(SHEET_INDEX, row, column, input)
    current.externalFormulaInputs.set(address, {
      evaluated: input,
      source: input,
    })
    return { applied: true, pendingLoads }
  }

  current.model.setUserInput(SHEET_INDEX, row, column, externalFormula.evaluated)
  current.externalFormulaInputs.set(address, externalFormula)
  return { applied: true, pendingLoads: [] }
}

export function writePlainCellInput(
  current: SheetWorkbookState,
  row: number,
  column: number,
  input: string,
): SheetCellInputResult {
  current.model.setUserInput(SHEET_INDEX, row, column, input)
  current.externalFormulaInputs.delete(metadataCellAddress(row, column))
  return { applied: true, pendingLoads: [] }
}

export function nextPendingCommitId(pendingExternalFormulaCommitRef: MutableRefObject<number>) {
  const pendingCommitId = pendingExternalFormulaCommitRef.current + 1
  pendingExternalFormulaCommitRef.current = pendingCommitId
  return pendingCommitId
}

export function retryCommitAfterLoads({
  commitCellInputAtRef,
  column,
  input,
  pendingCommitId,
  pendingExternalFormulaCommitRef,
  pendingLoads,
  row,
}: {
  column: number
  commitCellInputAtRef: MutableRefObject<(row: number, column: number, input: string) => boolean>
  input: string
  pendingCommitId: number
  pendingExternalFormulaCommitRef: MutableRefObject<number>
  pendingLoads: Promise<unknown>[]
  row: number
}) {
  void Promise.allSettled(pendingLoads).then(() => {
    if (pendingExternalFormulaCommitRef.current !== pendingCommitId) return
    commitCellInputAtRef.current(row, column, input)
  })
}
