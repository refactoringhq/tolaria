import type { MutableRefObject } from 'react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { IdleHandle } from '../../utils/sheetBrowserScheduling'
import type { SheetBodyDirtyRows } from '../../utils/sheetWorkbook'
import type { SheetWorkbookState } from './sheetEditorTypes'
import { type UseSheetWorkbookControllerOptions, useWorkbookBuildLifecycle } from './useSheetWorkbookBuildLifecycle'
import { resetDirtyTracking, useWorkbookSerialization } from './useSheetWorkbookSerialization'

function useWorkbookCleanup(options: {
  cancelScheduledSerialize: () => void
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
  dirtyWorkbookGenerationRef: MutableRefObject<number | null>
  pendingExternalFormulaCommitRef: MutableRefObject<number>
  serializeCurrentWorkbook: (expectedGeneration?: number) => boolean
  workbookGenerationRef: MutableRefObject<number>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}) {
  const {
    cancelScheduledSerialize,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    pendingExternalFormulaCommitRef,
    serializeCurrentWorkbook,
    workbookGenerationRef,
    workbookRef,
  } = options
  useEffect(
    () => () => {
      pendingExternalFormulaCommitRef.current += 1
      serializeCurrentWorkbook(workbookRef.current?.generation)
      cancelScheduledSerialize()
      workbookRef.current = null
      resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
      workbookGenerationRef.current += 1
    },
    [
      cancelScheduledSerialize,
      dirtyBodyRowsRef,
      dirtyWorkbookGenerationRef,
      pendingExternalFormulaCommitRef,
      serializeCurrentWorkbook,
      workbookGenerationRef,
      workbookRef,
    ],
  )
}

function useWorkbookRefresh({
  refreshSequenceRef,
  setWorkbook,
  workbookRef,
}: {
  refreshSequenceRef: MutableRefObject<number>
  setWorkbook: (workbook: SheetWorkbookState | null) => void
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}) {
  return useCallback(() => {
    const current = workbookRef.current
    if (!current) return
    refreshSequenceRef.current += 1
    const nextWorkbook = {
      externalFormulaInputs: current.externalFormulaInputs,
      generation: current.generation,
      model: current.model,
      path: current.path,
      refreshId: Date.now() + refreshSequenceRef.current,
    }
    workbookRef.current = nextWorkbook
    setWorkbook(nextWorkbook)
  }, [refreshSequenceRef, setWorkbook, workbookRef])
}

function useWorkbookControllerRefs(
  content: string,
  path: string,
  onContentChange: (path: string, content: string) => void,
) {
  const dirtyBodyRowsRef = useRef<SheetBodyDirtyRows>(null)
  const dirtyWorkbookGenerationRef = useRef<number | null>(null)
  const idleSerializeRef = useRef<IdleHandle | null>(null)
  const serializeTimerRef = useRef<number | null>(null)
  const lastEmittedContentRef = useRef<string | null>(null)
  const lastEmittedPathRef = useRef<string | null>(null)
  const latestContentPathRef = useRef(path)
  const latestContentRef = useRef(content)
  const onContentChangeRef = useRef(onContentChange)
  const refreshSequenceRef = useRef(0)
  const trackedOpenPathRef = useRef<string | null>(null)
  const workbookGenerationRef = useRef(0)
  const workbookPathRef = useRef(path)
  const workbookRef = useRef<SheetWorkbookState | null>(null)
  useEffect(() => {
    onContentChangeRef.current = onContentChange
  }, [onContentChange])
  return {
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    idleSerializeRef,
    serializeTimerRef,
    lastEmittedContentRef,
    lastEmittedPathRef,
    latestContentPathRef,
    latestContentRef,
    onContentChangeRef,
    refreshSequenceRef,
    trackedOpenPathRef,
    workbookGenerationRef,
    workbookPathRef,
    workbookRef,
  }
}

function useWorkbookMaintenance(options: {
  refs: ReturnType<typeof useWorkbookControllerRefs>
  pendingExternalFormulaCommitRef: MutableRefObject<number>
  cancelScheduledSerialize: () => void
  serializeCurrentWorkbook: (expectedGeneration?: number) => boolean
  setWorkbook: (workbook: SheetWorkbookState | null) => void
}) {
  const {
    refs,
    pendingExternalFormulaCommitRef,
    cancelScheduledSerialize,
    serializeCurrentWorkbook,
    setWorkbook,
  } = options
  const {
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    refreshSequenceRef,
    workbookGenerationRef,
    workbookRef,
  } = refs
  useWorkbookCleanup({
    cancelScheduledSerialize,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    pendingExternalFormulaCommitRef,
    serializeCurrentWorkbook,
    workbookGenerationRef,
    workbookRef,
  })
  return useWorkbookRefresh({ refreshSequenceRef, setWorkbook, workbookRef })
}

export function useSheetWorkbookController({
  content,
  externalFormulaContextForBuild,
  nativeExternalFormulaInputsForBuild,
  onContentChange,
  path,
  pendingExternalFormulaCommitRef,
  shouldWaitForInitialExternalFormulaResolution,
}: UseSheetWorkbookControllerOptions) {
  const [workbook, setWorkbook] = useState<SheetWorkbookState | null>(null),
    [error, setError] = useState<string | null>(null)
  const refs = useWorkbookControllerRefs(content, path, onContentChange)
  const { workbookRef } = refs

  const { cancelScheduledSerialize, scheduleSerialize, serializeCurrentWorkbook } = useWorkbookSerialization({
    ...refs,
  })

  useWorkbookBuildLifecycle({
    ...refs,
    cancelScheduledSerialize,
    content,
    externalFormulaContextForBuild,
    nativeExternalFormulaInputsForBuild,
    onContentChange,
    path,
    pendingExternalFormulaCommitRef,
    serializeCurrentWorkbook,
    setError,
    setWorkbook,
    shouldWaitForInitialExternalFormulaResolution,
  })

  const refreshWorkbook = useWorkbookMaintenance({
    refs,
    pendingExternalFormulaCommitRef,
    cancelScheduledSerialize,
    serializeCurrentWorkbook,
    setWorkbook,
  })

  return {
    cancelScheduledSerialize,
    error,
    refreshWorkbook,
    scheduleSerialize,
    serializeCurrentWorkbook,
    workbook,
    workbookRef,
  }
}
