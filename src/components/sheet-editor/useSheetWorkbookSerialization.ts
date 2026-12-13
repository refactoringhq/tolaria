import type { MutableRefObject } from 'react'
import { useCallback } from 'react'
import { notePathsMatch } from '../../utils/notePathIdentity'
import { cancelIdle, type IdleHandle, scheduleIdle } from '../../utils/sheetBrowserScheduling'
import { canSerializeSheetWorkbook, clearSheetWorkbookDirty, markSheetWorkbookDirty } from '../../utils/sheetDirtyState'
import { mergeDirtyBodyRows } from '../../utils/sheetSelection'
import { buildSheetContent, type SheetBodyDirtyRows } from '../../utils/sheetWorkbook'
import type { ScheduleSheetSerializeOptions, SheetWorkbookState } from './sheetEditorTypes'
import { skipIfReleasedWorkbookModel } from './sheetReleasedModel'

const SERIALIZE_DEBOUNCE_MS = 450

export function resetDirtyTracking(
  dirtyWorkbookGenerationRef: MutableRefObject<number | null>,
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>,
) {
  clearSheetWorkbookDirty(dirtyWorkbookGenerationRef)
  dirtyBodyRowsRef.current = null
}

function cancelPendingSerialize(
  idleSerializeRef: MutableRefObject<IdleHandle | null>,
  serializeTimerRef: MutableRefObject<number | null>,
) {
  if (serializeTimerRef.current !== null) {
    window.clearTimeout(serializeTimerRef.current)
    serializeTimerRef.current = null
  }
  if (idleSerializeRef.current !== null) {
    cancelIdle(idleSerializeRef.current)
    idleSerializeRef.current = null
  }
}


function buildCurrentSheetContent({
  current,
  dirtyBodyRowsRef,
  sourceContent,
}: {
  current: SheetWorkbookState
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
  sourceContent: string
}): string | null {
  return skipIfReleasedWorkbookModel('serialization', null, () =>
    buildSheetContent(sourceContent, current.model, current.externalFormulaInputs, {
      bodyRows: dirtyBodyRowsRef.current,
    }),
  )
}


interface WorkbookSerializationOptions {
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
  dirtyWorkbookGenerationRef: MutableRefObject<number | null>
  idleSerializeRef: MutableRefObject<IdleHandle | null>
  lastEmittedContentRef: MutableRefObject<string | null>
  lastEmittedPathRef: MutableRefObject<string | null>
  latestContentPathRef: MutableRefObject<string>
  latestContentRef: MutableRefObject<string>
  onContentChangeRef: MutableRefObject<(path: string, content: string) => void>
  serializeTimerRef: MutableRefObject<number | null>
  workbookPathRef: MutableRefObject<string>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}

function useCancelScheduledSerialize({
  idleSerializeRef,
  serializeTimerRef,
}: Pick<WorkbookSerializationOptions, 'idleSerializeRef' | 'serializeTimerRef'>) {
  return useCallback(() => {
    cancelPendingSerialize(idleSerializeRef, serializeTimerRef)
  }, [idleSerializeRef, serializeTimerRef])
}

function useSerializeCurrentWorkbook(
  options: Omit<WorkbookSerializationOptions, 'idleSerializeRef' | 'serializeTimerRef'>,
) {
  const {
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    lastEmittedContentRef,
    lastEmittedPathRef,
    latestContentPathRef,
    latestContentRef,
    onContentChangeRef,
    workbookPathRef,
    workbookRef,
  } = options
  return useCallback(
    (expectedGeneration?: number) => {
      const current = workbookRef.current
      if (
        !current ||
        !canSerializeSheetWorkbook({
          current,
          dirtyGeneration: dirtyWorkbookGenerationRef.current,
          expectedGeneration,
          latestContentPath: latestContentPathRef.current,
          pathsMatch: notePathsMatch,
          workbookPath: workbookPathRef.current,
        })
      )
        return false

      const sourceContent = latestContentRef.current
      const sourcePath = current.path
      const nextContent = buildCurrentSheetContent({
        current,
        dirtyBodyRowsRef,
        sourceContent,
      })
      if (nextContent === null) return false
      if (nextContent === sourceContent) {
        resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
        return false
      }
      if (nextContent === lastEmittedContentRef.current && sourcePath === lastEmittedPathRef.current) {
        resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
        return false
      }

      lastEmittedPathRef.current = sourcePath
      lastEmittedContentRef.current = nextContent
      latestContentRef.current = nextContent
      latestContentPathRef.current = sourcePath
      resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
      onContentChangeRef.current(sourcePath, nextContent)
      return true
    },
    [
      dirtyBodyRowsRef,
      dirtyWorkbookGenerationRef,
      lastEmittedContentRef,
      lastEmittedPathRef,
      latestContentPathRef,
      latestContentRef,
      onContentChangeRef,
      workbookPathRef,
      workbookRef,
    ],
  )
}

function useScheduleWorkbookSerialize({
  cancelScheduledSerialize,
  dirtyBodyRowsRef,
  dirtyWorkbookGenerationRef,
  idleSerializeRef,
  serializeCurrentWorkbook,
  serializeTimerRef,
  workbookRef,
}: Pick<
  WorkbookSerializationOptions,
  'dirtyBodyRowsRef' | 'dirtyWorkbookGenerationRef' | 'idleSerializeRef' | 'serializeTimerRef' | 'workbookRef'
> & {
  cancelScheduledSerialize: () => void
  serializeCurrentWorkbook: (expectedGeneration?: number) => boolean
}) {
  return useCallback(
    (options: ScheduleSheetSerializeOptions = {}) => {
      const shouldMarkDirty = options.dirty !== false
      markSheetWorkbookDirty(dirtyWorkbookGenerationRef, workbookRef.current, shouldMarkDirty)
      if (shouldMarkDirty) dirtyBodyRowsRef.current = mergeDirtyBodyRows(dirtyBodyRowsRef.current, options.bodyRows)
      cancelScheduledSerialize()
      const generation = workbookRef.current?.generation
      serializeTimerRef.current = window.setTimeout(() => {
        serializeTimerRef.current = null
        idleSerializeRef.current = scheduleIdle(() => {
          idleSerializeRef.current = null
          serializeCurrentWorkbook(generation)
        })
      }, SERIALIZE_DEBOUNCE_MS)
    },
    [
      cancelScheduledSerialize,
      dirtyBodyRowsRef,
      dirtyWorkbookGenerationRef,
      idleSerializeRef,
      serializeCurrentWorkbook,
      serializeTimerRef,
      workbookRef,
    ],
  )
}

export function useWorkbookSerialization(options: WorkbookSerializationOptions) {
  const cancelScheduledSerialize = useCancelScheduledSerialize(options)
  const serializeCurrentWorkbook = useSerializeCurrentWorkbook(options)
  const scheduleSerialize = useScheduleWorkbookSerialize({
    ...options,
    cancelScheduledSerialize,
    serializeCurrentWorkbook,
  })

  return {
    cancelScheduledSerialize,
    scheduleSerialize,
    serializeCurrentWorkbook,
  }
}
