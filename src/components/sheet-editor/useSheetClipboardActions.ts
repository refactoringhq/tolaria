import type { Dispatch, MutableRefObject, ClipboardEvent as ReactClipboardEvent, SetStateAction } from 'react'
import { useCallback, useEffect, useRef } from 'react'
import { cancelIdle, type IdleHandle, scheduleIdle } from '../../utils/sheetBrowserScheduling'
import {
  buildTolariaSheetClipboardPayload,
  parseTolariaSheetClipboardPayload,
  rangesIntersect,
  shiftedClipboardCellInput,
  TOLARIA_SHEET_CLIPBOARD_MIME,
  type TolariaSheetClipboardPayload,
  writeTolariaSheetClipboard,
} from '../../utils/sheetClipboard'
import type { SheetContextMenuState } from '../../utils/sheetContextMenuState'
import { dirtyRowsForArea, dirtyRowsForSelectedRange, selectedRangeArea } from '../../utils/sheetSelection'
import { SHEET_INDEX } from '../../utils/sheetWorkbook'
import {
  type FormulaAutocompleteState,
  isEditableTarget,
  isSheetCommandTarget,
  type SheetWikilinkAutocompleteState,
} from './sheetEditorHelpers'
import type { ScheduleSheetSerializeOptions, SheetWorkbookState } from './sheetEditorTypes'
import { skipIfReleasedWorkbookModel } from './sheetReleasedModel'

const SHEET_PASTE_CHUNK_SIZE = 100

interface PendingExternalFormulaCell {
  column: number
  input: string
  pendingLoads: Promise<unknown>[]
  row: number
}

interface SheetCellInputResult {
  applied: boolean
  pendingLoads: Promise<unknown>[]
}

interface UseSheetClipboardActionsOptions {
  refreshWorkbook: () => void
  scheduleSelectionChromePatch: () => void
  scheduleSerialize: (options?: ScheduleSheetSerializeOptions) => void
  setFormulaAutocomplete: Dispatch<SetStateAction<FormulaAutocompleteState | null>>
  setSheetContextMenu: Dispatch<SetStateAction<SheetContextMenuState | null>>
  setWikilinkAutocomplete: Dispatch<SetStateAction<SheetWikilinkAutocompleteState | null>>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
  writeCellInputAt: (current: SheetWorkbookState, row: number, column: number, input: string) => SheetCellInputResult
}

function clipboardOperations(payload: TolariaSheetClipboardPayload, targetArea: ReturnType<typeof selectedRangeArea>) {
  return payload.cells.flatMap((row, rowOffset) =>
    row.map((input, columnOffset) => ({
      column: targetArea.column + columnOffset,
      input: shiftedClipboardCellInput(input, {
        columnOffset,
        destinationColumn: targetArea.column + columnOffset,
        destinationRow: targetArea.row + rowOffset,
        payload,
        rowOffset,
      }),
      row: targetArea.row + rowOffset,
    })),
  )
}

function sourceArea(payload: TolariaSheetClipboardPayload) {
  return {
    sheet: SHEET_INDEX,
    row: payload.source.row,
    column: payload.source.column,
    width: payload.source.width,
    height: payload.source.height,
  }
}

function destinationArea(payload: TolariaSheetClipboardPayload, targetArea: ReturnType<typeof selectedRangeArea>) {
  return {
    sheet: SHEET_INDEX,
    row: targetArea.row,
    column: targetArea.column,
    width: payload.source.width,
    height: payload.source.height,
  }
}

function clearCutSourceIfNeeded(
  current: SheetWorkbookState,
  payload: TolariaSheetClipboardPayload,
  targetArea: ReturnType<typeof selectedRangeArea>,
  dirtyRows: Set<number>,
) {
  if (payload.action !== 'cut' || payload.source.path !== current.path) return
  const cutSourceArea = sourceArea(payload)
  if (rangesIntersect(cutSourceArea, destinationArea(payload, targetArea))) return

  current.model.rangeClearContents(
    SHEET_INDEX,
    cutSourceArea.row,
    cutSourceArea.column,
    cutSourceArea.row + cutSourceArea.height - 1,
    cutSourceArea.column + cutSourceArea.width - 1,
  )
  for (const row of dirtyRowsForArea(cutSourceArea)) dirtyRows.add(row)
}

function usePendingExternalFormulaRetry({
  refreshWorkbook,
  scheduleSelectionChromePatch,
  scheduleSerialize,
  workbookRef,
  writeCellInputAt,
}: UseSheetClipboardActionsOptions) {
  return useCallback(
    (pendingCells: PendingExternalFormulaCell[], jobId: number, currentJobId: () => number) => {
      if (pendingCells.length === 0) return

      void Promise.allSettled(pendingCells.flatMap((cell) => cell.pendingLoads)).then(() => {
        if (currentJobId() !== jobId) return
        const current = workbookRef.current
        if (!current) return

        skipIfReleasedWorkbookModel('paste', false, () => {
          current.model.pauseEvaluation()
          try {
            for (const cell of pendingCells) {
              if (current.model.getCellContent(SHEET_INDEX, cell.row, cell.column) !== cell.input) continue
              writeCellInputAt(current, cell.row, cell.column, cell.input)
            }
          } finally {
            current.model.resumeEvaluation()
          }

          current.model.evaluate()
          refreshWorkbook()
          scheduleSelectionChromePatch()
          scheduleSerialize({ bodyRows: pendingCells.map((cell) => cell.row) })
          return true
        })
      })
    },
    [refreshWorkbook, scheduleSelectionChromePatch, scheduleSerialize, workbookRef, writeCellInputAt],
  )
}

type RetryPendingExternalFormulaCells = (
  pendingCells: PendingExternalFormulaCell[],
  jobId: number,
  currentJobId: () => number,
) => void

type TolariaClipboardPasteOptions = Pick<
  UseSheetClipboardActionsOptions,
  'refreshWorkbook' | 'scheduleSelectionChromePatch' | 'scheduleSerialize' | 'workbookRef' | 'writeCellInputAt'
> & {
  cancelPendingPaste: () => void
  pasteIdleRef: MutableRefObject<IdleHandle | null>
  pasteJobRef: MutableRefObject<number>
  retryPendingExternalFormulaCells: RetryPendingExternalFormulaCells
}

type ClipboardOperation = ReturnType<typeof clipboardOperations>[number]

interface TolariaClipboardPasteJob {
  dirtyRows: Set<number>
  jobId: number
  operationIndex: number
  operations: ClipboardOperation[]
  options: TolariaClipboardPasteOptions
  payload: TolariaSheetClipboardPayload
  pendingCells: PendingExternalFormulaCell[]
  targetArea: ReturnType<typeof selectedRangeArea>
}

function isActivePasteJob(job: TolariaClipboardPasteJob): boolean {
  return job.options.pasteJobRef.current === job.jobId
}

function finishPasteJob(job: TolariaClipboardPasteJob): void {
  const { options } = job
  const latest = options.workbookRef.current
  if (!latest || !isActivePasteJob(job)) return

  skipIfReleasedWorkbookModel('paste', false, () => {
    clearCutSourceIfNeeded(latest, job.payload, job.targetArea, job.dirtyRows)
    latest.model.evaluate()
    options.refreshWorkbook()
    options.scheduleSelectionChromePatch()
    options.scheduleSerialize({ bodyRows: job.dirtyRows })
    options.retryPendingExternalFormulaCells(job.pendingCells, job.jobId, () => options.pasteJobRef.current)
    return true
  })
}

function writePasteChunk(
  latest: SheetWorkbookState,
  job: TolariaClipboardPasteJob,
  chunkOperations: ClipboardOperation[],
): boolean {
  return skipIfReleasedWorkbookModel('paste', false, () => {
    latest.model.pauseEvaluation()
    try {
      for (const operation of chunkOperations) {
        const result = job.options.writeCellInputAt(latest, operation.row, operation.column, operation.input)
        if (result.pendingLoads.length > 0) job.pendingCells.push({ ...operation, pendingLoads: result.pendingLoads })
      }
    } finally {
      latest.model.resumeEvaluation()
    }
    return true
  })
}

function runPasteJobChunk(job: TolariaClipboardPasteJob): void {
  const { options } = job
  options.pasteIdleRef.current = null
  if (!isActivePasteJob(job)) return

  const latest = options.workbookRef.current
  if (!latest) return
  const endIndex = Math.min(job.operationIndex + SHEET_PASTE_CHUNK_SIZE, job.operations.length)
  if (!writePasteChunk(latest, job, job.operations.slice(job.operationIndex, endIndex))) return
  job.operationIndex = endIndex

  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
  if (job.operationIndex < job.operations.length) {
    options.pasteIdleRef.current = scheduleIdle(() => runPasteJobChunk(job))
    return
  }
  finishPasteJob(job)
}

function startTolariaClipboardPaste(
  options: TolariaClipboardPasteOptions,
  payload: TolariaSheetClipboardPayload,
): boolean {
  const current = options.workbookRef.current
  if (!current) return false

  const targetArea = selectedRangeArea(current.model)
  if (targetArea.sheet !== SHEET_INDEX) return false

  const operations = clipboardOperations(payload, targetArea)
  if (operations.length === 0) return false

  options.cancelPendingPaste()
  const job: TolariaClipboardPasteJob = {
    dirtyRows: dirtyRowsForArea(targetArea),
    jobId: options.pasteJobRef.current,
    operationIndex: 0,
    operations,
    options,
    payload,
    pendingCells: [],
    targetArea,
  }
  options.pasteIdleRef.current = scheduleIdle(() => runPasteJobChunk(job))
  return true
}

function useTolariaClipboardPaste({
  cancelPendingPaste,
  pasteIdleRef,
  pasteJobRef,
  refreshWorkbook,
  retryPendingExternalFormulaCells,
  scheduleSelectionChromePatch,
  scheduleSerialize,
  workbookRef,
  writeCellInputAt,
}: TolariaClipboardPasteOptions) {
  return useCallback(
    (payload: TolariaSheetClipboardPayload) => startTolariaClipboardPaste({
      cancelPendingPaste,
      pasteIdleRef,
      pasteJobRef,
      refreshWorkbook,
      retryPendingExternalFormulaCells,
      scheduleSelectionChromePatch,
      scheduleSerialize,
      workbookRef,
      writeCellInputAt,
    }, payload),
    [
      cancelPendingPaste,
      pasteIdleRef,
      pasteJobRef,
      refreshWorkbook,
      retryPendingExternalFormulaCells,
      scheduleSelectionChromePatch,
      scheduleSerialize,
      workbookRef,
      writeCellInputAt,
    ],
  )
}

function scheduleSelectedRowsSerialization(
  workbookRef: MutableRefObject<SheetWorkbookState | null>,
  scheduleSerialize: (options?: ScheduleSheetSerializeOptions) => void,
) {
  const current = workbookRef.current
  scheduleSerialize({
    bodyRows: current ? dirtyRowsForSelectedRange(current.model) : 'all',
  })
}

function useTolariaCopyCaptureHandler(workbookRef: MutableRefObject<SheetWorkbookState | null>) {
  return useCallback(
    (event: ReactClipboardEvent<HTMLDivElement>, action: TolariaSheetClipboardPayload['action']) => {
      if (isEditableTarget(event.target) || isSheetCommandTarget(event.target)) return false
      const current = workbookRef.current
      if (!current) return false

      const payload = buildTolariaSheetClipboardPayload(
        current.model,
        current.path,
        action,
        current.externalFormulaInputs,
      )
      if (!payload) return false

      writeTolariaSheetClipboard(event.clipboardData, payload)
      event.preventDefault()
      event.stopPropagation()
      return true
    },
    [workbookRef],
  )
}

function useSheetCopyCutCaptureHandlers({
  scheduleSerialize,
  workbookRef,
}: Pick<UseSheetClipboardActionsOptions, 'scheduleSerialize' | 'workbookRef'>) {
  const handleTolariaSheetCopyCapture = useTolariaCopyCaptureHandler(workbookRef)

  const handleCopyCapture = useCallback(
    (event: ReactClipboardEvent<HTMLDivElement>) => {
      handleTolariaSheetCopyCapture(event, 'copy')
    },
    [handleTolariaSheetCopyCapture],
  )

  const handleCutCapture = useCallback(
    (event: ReactClipboardEvent<HTMLDivElement>) => {
      if (!handleTolariaSheetCopyCapture(event, 'cut')) scheduleSerialize()
    },
    [handleTolariaSheetCopyCapture, scheduleSerialize],
  )

  return { handleCopyCapture, handleCutCapture }
}

function useSheetPasteCaptureHandler({
  applyTolariaClipboardPaste,
  scheduleSerialize,
  setFormulaAutocomplete,
  setSheetContextMenu,
  setWikilinkAutocomplete,
  workbookRef,
}: Pick<
  UseSheetClipboardActionsOptions,
  'scheduleSerialize' | 'setFormulaAutocomplete' | 'setSheetContextMenu' | 'setWikilinkAutocomplete' | 'workbookRef'
> & {
  applyTolariaClipboardPaste: (payload: TolariaSheetClipboardPayload) => boolean
}) {
  return useCallback(
    (event: ReactClipboardEvent<HTMLDivElement>) => {
      if (isEditableTarget(event.target) || isSheetCommandTarget(event.target)) {
        scheduleSelectedRowsSerialization(workbookRef, scheduleSerialize)
        return
      }

      const payload = parseTolariaSheetClipboardPayload(event.clipboardData.getData(TOLARIA_SHEET_CLIPBOARD_MIME))
      if (!payload || !applyTolariaClipboardPaste(payload)) {
        scheduleSelectedRowsSerialization(workbookRef, scheduleSerialize)
        return
      }

      event.preventDefault()
      event.stopPropagation()
      setFormulaAutocomplete(null)
      setWikilinkAutocomplete(null)
      setSheetContextMenu(null)
    },
    [
      applyTolariaClipboardPaste,
      scheduleSerialize,
      setFormulaAutocomplete,
      setSheetContextMenu,
      setWikilinkAutocomplete,
      workbookRef,
    ],
  )
}

function useClipboardEventHandlers(
  options: Pick<
    UseSheetClipboardActionsOptions,
    'scheduleSerialize' | 'setFormulaAutocomplete' | 'setSheetContextMenu' | 'setWikilinkAutocomplete' | 'workbookRef'
  > & {
    applyTolariaClipboardPaste: (payload: TolariaSheetClipboardPayload) => boolean
  },
) {
  const { handleCopyCapture, handleCutCapture } = useSheetCopyCutCaptureHandlers(options)
  const handlePasteCapture = useSheetPasteCaptureHandler(options)

  return { handleCopyCapture, handleCutCapture, handlePasteCapture }
}

export function useSheetClipboardActions(options: UseSheetClipboardActionsOptions) {
  const { refreshWorkbook, scheduleSelectionChromePatch, scheduleSerialize, setFormulaAutocomplete } = options
  const { setSheetContextMenu, setWikilinkAutocomplete, workbookRef, writeCellInputAt } = options
  const pasteJobRef = useRef(0)
  const pasteIdleRef = useRef<IdleHandle | null>(null)

  const cancelPendingPaste = useCallback(() => {
    pasteJobRef.current += 1
    if (pasteIdleRef.current !== null) {
      cancelIdle(pasteIdleRef.current)
      pasteIdleRef.current = null
    }
  }, [])

  useEffect(() => cancelPendingPaste, [cancelPendingPaste])

  const retryPendingExternalFormulaCells = usePendingExternalFormulaRetry({
    refreshWorkbook,
    scheduleSelectionChromePatch,
    scheduleSerialize,
    setFormulaAutocomplete,
    setSheetContextMenu,
    setWikilinkAutocomplete,
    workbookRef,
    writeCellInputAt,
  })

  const applyTolariaClipboardPaste = useTolariaClipboardPaste({
    cancelPendingPaste,
    pasteIdleRef,
    pasteJobRef,
    refreshWorkbook,
    retryPendingExternalFormulaCells,
    scheduleSelectionChromePatch,
    scheduleSerialize,
    workbookRef,
    writeCellInputAt,
  })

  const { handleCopyCapture, handleCutCapture, handlePasteCapture } = useClipboardEventHandlers({
    applyTolariaClipboardPaste,
    scheduleSerialize,
    setFormulaAutocomplete,
    setSheetContextMenu,
    setWikilinkAutocomplete,
    workbookRef,
  })

  return {
    cancelPendingPaste,
    handleCopyCapture,
    handleCutCapture,
    handlePasteCapture,
  }
}
