import type { Model } from '@ironcalc/workbook'
import type { MutableRefObject } from 'react'
import { useEffect, useMemo } from 'react'
import { trackSheetEditorOpened } from '../../lib/productAnalytics'
import { ensureIronCalcReady } from '../../utils/sheetEngineReadiness'
import type { SheetExternalFormulaInput } from '../../utils/sheetExternalFormulaWorker'
import {
  buildWorkbook,
  type SheetBodyDirtyRows,
  type SheetExternalFormulaContext,
  summarizeSheetContent,
} from '../../utils/sheetWorkbook'
import type { SheetWorkbookState } from './sheetEditorTypes'
import { resetDirtyTracking } from './useSheetWorkbookSerialization'

export interface UseSheetWorkbookControllerOptions {
  content: string
  externalFormulaContextForBuild?: SheetExternalFormulaContext
  nativeExternalFormulaInputsForBuild?: Map<string, SheetExternalFormulaInput> | null
  onContentChange: (path: string, content: string) => void
  path: string
  pendingExternalFormulaCommitRef: MutableRefObject<number>
  shouldWaitForInitialExternalFormulaResolution?: (workbookAlreadyBuilt: boolean) => boolean
}

// Only a model IronCalc never received is freed by hand. A displayed model is
// released by dropping it: IronCalc's own DOM listeners can outlive the grid and
// still call it, and wasm-bindgen's FinalizationRegistry frees it once nothing
// can reach it (TOL-556).
function releaseUndisplayedWorkbookModel(model: Model | null): void {
  if (!model) return
  try {
    model.free()
  } catch (error) {
    console.warn('[sheet-editor] Failed to release workbook model:', error)
  }
}

function shouldSkipWorkbookRebuild({
  content,
  lastEmittedContentRef,
  lastEmittedPathRef,
  path,
}: Pick<UseSheetWorkbookControllerOptions, 'content' | 'path'> & {
  lastEmittedContentRef: MutableRefObject<string | null>
  lastEmittedPathRef: MutableRefObject<string | null>
}) {
  return content === lastEmittedContentRef.current && path === lastEmittedPathRef.current
}

function nextWorkbookState({
  build,
  generation,
  path,
}: {
  build: ReturnType<typeof buildWorkbook>
  generation: number
  path: string
}): SheetWorkbookState {
  return {
    externalFormulaInputs: build.externalFormulaInputs,
    generation,
    model: build.model,
    path,
    refreshId: Date.now(),
  }
}


function publishWorkbook(options: {
  build: ReturnType<typeof buildWorkbook>
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
  dirtyWorkbookGenerationRef: MutableRefObject<number | null>
  generation: number
  path: string
  setWorkbook: (workbook: SheetWorkbookState | null) => void
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}) {
  const {
    build,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    generation,
    path,
    setWorkbook,
    workbookRef,
  } = options
  const nextWorkbook = nextWorkbookState({ build, generation, path })
  workbookRef.current = nextWorkbook
  resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
  setWorkbook(nextWorkbook)
}

function trackSheetOpenIfNeeded(content: string, path: string, trackedOpenPathRef: MutableRefObject<string | null>) {
  if (trackedOpenPathRef.current === path) return
  trackSheetEditorOpened(summarizeSheetContent(content))
  trackedOpenPathRef.current = path
}

function syncIncomingWorkbookContent(
  options: Pick<UseSheetWorkbookControllerOptions, 'content' | 'path'> & {
    dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
    dirtyWorkbookGenerationRef: MutableRefObject<number | null>
    latestContentPathRef: MutableRefObject<string>
    latestContentRef: MutableRefObject<string>
    workbookPathRef: MutableRefObject<string>
  },
) {
  const {
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    latestContentPathRef,
    latestContentRef,
    path,
    workbookPathRef,
  } = options
  latestContentRef.current = content
  latestContentPathRef.current = path
  workbookPathRef.current = path
  resetDirtyTracking(dirtyWorkbookGenerationRef, dirtyBodyRowsRef)
}

function shouldIgnoreWorkbookBuild(
  cancelled: boolean,
  generation: number,
  workbookGenerationRef: MutableRefObject<number>,
) {
  return cancelled || workbookGenerationRef.current !== generation
}

function reportWorkbookBuildError({
  cancelled,
  caught,
  generation,
  setError,
  workbookGenerationRef,
}: {
  cancelled: boolean
  caught: unknown
  generation: number
  setError: (error: string | null) => void
  workbookGenerationRef: MutableRefObject<number>
}) {
  if (shouldIgnoreWorkbookBuild(cancelled, generation, workbookGenerationRef)) return
  const message = caught instanceof Error ? caught.message : String(caught)
  setError(message)
}

interface WorkbookBuildLifecycleOptions extends UseSheetWorkbookControllerOptions {
  cancelScheduledSerialize: () => void
  dirtyBodyRowsRef: MutableRefObject<SheetBodyDirtyRows>
  dirtyWorkbookGenerationRef: MutableRefObject<number | null>
  lastEmittedContentRef: MutableRefObject<string | null>
  lastEmittedPathRef: MutableRefObject<string | null>
  latestContentPathRef: MutableRefObject<string>
  latestContentRef: MutableRefObject<string>
  serializeCurrentWorkbook: (expectedGeneration?: number) => boolean
  setError: (error: string | null) => void
  setWorkbook: (workbook: SheetWorkbookState | null) => void
  trackedOpenPathRef: MutableRefObject<string | null>
  workbookGenerationRef: MutableRefObject<number>
  workbookPathRef: MutableRefObject<string>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}

function deferInitialWorkbookBuildIfNeeded(
  options: Pick<
    WorkbookBuildLifecycleOptions,
    | 'content'
    | 'dirtyBodyRowsRef'
    | 'dirtyWorkbookGenerationRef'
    | 'latestContentPathRef'
    | 'latestContentRef'
    | 'path'
    | 'setError'
    | 'shouldWaitForInitialExternalFormulaResolution'
    | 'workbookPathRef'
    | 'workbookRef'
  >,
) {
  const {
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    latestContentPathRef,
    latestContentRef,
    path,
    setError,
    shouldWaitForInitialExternalFormulaResolution,
    workbookPathRef,
    workbookRef,
  } = options
  if (!shouldWaitForInitialExternalFormulaResolution?.(workbookRef.current !== null)) return false
  setError(null)
  syncIncomingWorkbookContent({
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    latestContentPathRef,
    latestContentRef,
    path,
    workbookPathRef,
  })
  return true
}

function startWorkbookBuild(options: WorkbookBuildLifecycleOptions, generation: number): () => void {
  const {
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    externalFormulaContextForBuild,
    nativeExternalFormulaInputsForBuild,
    path,
    setError,
    setWorkbook,
    trackedOpenPathRef,
    workbookGenerationRef,
    workbookRef,
  } = options
  let cancelled = false
  let pendingModel: Model | null = null
  ensureIronCalcReady()
    .then(() => {
      if (shouldIgnoreWorkbookBuild(cancelled, generation, workbookGenerationRef)) return
      setError(null)
      const build = buildWorkbook(content, path, externalFormulaContextForBuild, nativeExternalFormulaInputsForBuild)
      pendingModel = build.model
      trackSheetOpenIfNeeded(content, path, trackedOpenPathRef)
      publishWorkbook({
        build,
        dirtyBodyRowsRef,
        dirtyWorkbookGenerationRef,
        generation,
        path,
        setWorkbook,
        workbookRef,
      })
      pendingModel = null
    })
    .catch((caught: unknown) => {
      reportWorkbookBuildError({
        cancelled,
        caught,
        generation,
        setError,
        workbookGenerationRef,
      })
    })
  return () => {
    cancelled = true
    releaseUndisplayedWorkbookModel(pendingModel)
  }
}

function prepareWorkbookRebuild(options: WorkbookBuildLifecycleOptions) {
  const {
    cancelScheduledSerialize,
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    latestContentPathRef,
    latestContentRef,
    path,
    pendingExternalFormulaCommitRef,
    serializeCurrentWorkbook,
    workbookPathRef,
  } = options
  cancelScheduledSerialize()
  serializeCurrentWorkbook()
  pendingExternalFormulaCommitRef.current += 1
  syncIncomingWorkbookContent({
    content,
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    latestContentPathRef,
    latestContentRef,
    path,
    workbookPathRef,
  })
}

function startWorkbookBuildIfChanged(options: WorkbookBuildLifecycleOptions): (() => void) | undefined {
  const { content, lastEmittedContentRef, lastEmittedPathRef, path, workbookGenerationRef } = options
  if (
    shouldSkipWorkbookRebuild({
      content,
      lastEmittedContentRef,
      lastEmittedPathRef,
      path,
    })
  )
    return undefined

  const generation = workbookGenerationRef.current + 1
  workbookGenerationRef.current = generation
  return startWorkbookBuild(options, generation)
}

function runWorkbookBuildLifecycle(options: WorkbookBuildLifecycleOptions) {
  if (deferInitialWorkbookBuildIfNeeded(options)) return undefined
  prepareWorkbookRebuild(options)
  return startWorkbookBuildIfChanged(options)
}

function useWorkbookBuildLifecycleState(options: WorkbookBuildLifecycleOptions) {
  const {
    dirtyBodyRowsRef,
    dirtyWorkbookGenerationRef,
    lastEmittedContentRef,
    lastEmittedPathRef,
    latestContentPathRef,
    latestContentRef,
    pendingExternalFormulaCommitRef,
    trackedOpenPathRef,
    workbookGenerationRef,
    workbookPathRef,
    workbookRef,
  } = options
  return useMemo(
    () => ({
      dirtyBodyRowsRef,
      dirtyWorkbookGenerationRef,
      lastEmittedContentRef,
      lastEmittedPathRef,
      latestContentPathRef,
      latestContentRef,
      pendingExternalFormulaCommitRef,
      trackedOpenPathRef,
      workbookGenerationRef,
      workbookPathRef,
      workbookRef,
    }),
    [
      dirtyBodyRowsRef,
      dirtyWorkbookGenerationRef,
      lastEmittedContentRef,
      lastEmittedPathRef,
      latestContentPathRef,
      latestContentRef,
      pendingExternalFormulaCommitRef,
      trackedOpenPathRef,
      workbookGenerationRef,
      workbookPathRef,
      workbookRef,
    ],
  )
}

function useWorkbookBuildLifecycleInputs(options: WorkbookBuildLifecycleOptions) {
  const {
    cancelScheduledSerialize,
    content,
    externalFormulaContextForBuild,
    nativeExternalFormulaInputsForBuild,
    onContentChange,
    path,
    serializeCurrentWorkbook,
    setError,
    setWorkbook,
    shouldWaitForInitialExternalFormulaResolution,
  } = options
  return useMemo(
    () => ({
      cancelScheduledSerialize,
      content,
      externalFormulaContextForBuild,
      nativeExternalFormulaInputsForBuild,
      onContentChange,
      path,
      serializeCurrentWorkbook,
      setError,
      setWorkbook,
      shouldWaitForInitialExternalFormulaResolution,
    }),
    [
      cancelScheduledSerialize,
      content,
      externalFormulaContextForBuild,
      nativeExternalFormulaInputsForBuild,
      onContentChange,
      path,
      serializeCurrentWorkbook,
      setError,
      setWorkbook,
      shouldWaitForInitialExternalFormulaResolution,
    ],
  )
}

export function useWorkbookBuildLifecycle(options: WorkbookBuildLifecycleOptions) {
  const state = useWorkbookBuildLifecycleState(options)
  const inputs = useWorkbookBuildLifecycleInputs(options)
  useEffect(() => runWorkbookBuildLifecycle({ ...state, ...inputs }), [inputs, state])
}
