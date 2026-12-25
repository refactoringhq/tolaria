import { useRef, useLayoutEffect, useCallback, useState } from 'react'
import type { useCreateBlockNote } from '@blocknote/react'
import { useEditorContentPathSignal } from '../hooks/useEditorContentPathSignal'
import { useRawMode } from '../hooks/useRawMode'
import { clearTableResizeState } from './tableResizeState'
import {
  buildCodeMirrorRestoreState,
  captureRawCodeMirrorRestoreState,
  captureRawEditorPositionSnapshot,
  captureRichEditorPositionSnapshot,
  type CodeMirrorRestoreState,
} from './editorModePosition'
import {
  type PendingRawExitContent,
  buildPendingRawExitContent,
  createRawModeContentTransition,
  rememberPendingRawExitContent,
  syncActiveTabIntoRawBuffer,
  withPendingRawExitContent,
  withRawModeContentOverride,
} from './editorRawModeSync'
import {
  createEditorModeRestoreTransition,
  type EditorModeRestoreTransition,
  useEditorModePositionSync,
} from './useEditorModePositionSync'

/** The content the raw editor opens on, from the tab's content and path. */
type RawEntryContent = (tabContent: string | null, path: string | null) => string | null

interface PendingRoundTripRawRestore {
  path: string
  state: CodeMirrorRestoreState
}

function getRoundTripRawRestore({
  activeTabPath,
  restoreTransition,
}: {
  activeTabPath: string | null
  restoreTransition: EditorModeRestoreTransition
}) {
  if (!activeTabPath) return null
  return restoreTransition.roundTripRawRestore?.path === activeTabPath
    ? restoreTransition.roundTripRawRestore.state
    : null
}

function buildPendingRawRestore({
  activeTabContent,
  activeTabPath,
  editor,
  restoreTransition,
  syncedContent,
}: {
  activeTabContent: string | null
  activeTabPath: string | null
  editor: ReturnType<typeof useCreateBlockNote>
  restoreTransition: EditorModeRestoreTransition
  syncedContent: string | null
}) {
  const roundTripRestore = getRoundTripRawRestore({
    activeTabPath,
    restoreTransition,
  })
  if (roundTripRestore) return roundTripRestore

  const nextContent = syncedContent ?? activeTabContent
  if (!nextContent) return null

  const richSnapshot = captureRichEditorPositionSnapshot(editor, document)
  return richSnapshot ? buildCodeMirrorRestoreState(editor, nextContent, richSnapshot) : null
}

function capturePendingRoundTripRawRestore(activeTabPath: string | null): PendingRoundTripRawRestore | null {
  if (!activeTabPath) return null

  const rawRestoreState = captureRawCodeMirrorRestoreState(document)
  return rawRestoreState ? { path: activeTabPath, state: rawRestoreState } : null
}

function resolveActiveTabContent({
  activeTabContent,
  activeTabPath,
  pendingRawExitContent,
}: {
  activeTabContent: string | null
  activeTabPath: string | null
  pendingRawExitContent: PendingRawExitContent | null
}) {
  if (activeTabPath && pendingRawExitContent?.path === activeTabPath) {
    return pendingRawExitContent.content
  }
  return activeTabContent
}

function useTrackRawBuffer({
  activeTabContent,
  activeTabPath,
  rawInitialContentRef,
  rawBufferPathRef,
  rawLatestContentRef,
  rawSourceContentRef,
}: {
  activeTabContent: string | null
  activeTabPath: string | null
  rawInitialContentRef: React.MutableRefObject<string | null>
  rawBufferPathRef: React.MutableRefObject<string | null>
  rawLatestContentRef: React.MutableRefObject<string | null>
  rawSourceContentRef: React.MutableRefObject<string | null>
}) {
  useLayoutEffect(() => {
    if (!activeTabPath) {
      rawLatestContentRef.current = null
      rawInitialContentRef.current = null
      rawBufferPathRef.current = null
      rawSourceContentRef.current = null
      return
    }

    if (rawBufferPathRef.current === activeTabPath) {
      return
    }

    rawLatestContentRef.current = activeTabContent
    rawInitialContentRef.current = activeTabContent
    rawBufferPathRef.current = activeTabContent === null ? null : activeTabPath
    rawSourceContentRef.current = activeTabContent
  }, [
    activeTabContent,
    activeTabPath,
    rawBufferPathRef,
    rawInitialContentRef,
    rawLatestContentRef,
    rawSourceContentRef,
  ])
}

function resetRawBufferState({
  rawInitialContentRef,
  rawBufferPathRef,
  rawLatestContentRef,
  rawSourceContentRef,
}: {
  rawInitialContentRef: React.MutableRefObject<string | null>
  rawBufferPathRef: React.MutableRefObject<string | null>
  rawLatestContentRef: React.MutableRefObject<string | null>
  rawSourceContentRef: React.MutableRefObject<string | null>
}) {
  rawInitialContentRef.current = null
  rawBufferPathRef.current = null
  rawLatestContentRef.current = null
  rawSourceContentRef.current = null
}

interface FlushPendingOptions {
  editor: ReturnType<typeof useCreateBlockNote>
  activeTabPath: string | null
  activeTabContent: string | null
  editorContentPath: string | null
  rawInitialContentRef: React.MutableRefObject<string | null>
  rawLatestContentRef: React.MutableRefObject<string | null>
  rawSourceContentRef: React.MutableRefObject<string | null>
  flushPendingEditorChangeRef?: React.MutableRefObject<(() => boolean) | null>
  restoreTransitionRef: React.MutableRefObject<EditorModeRestoreTransition>
  setRawModeContentOverride: React.Dispatch<React.SetStateAction<PendingRawExitContent | null>>
  vaultPath?: string
  entryContent?: RawEntryContent
}

function flushPendingIntoRawBuffer(options: FlushPendingOptions) {
  const { editor, activeTabPath, activeTabContent, entryContent, rawInitialContentRef, restoreTransitionRef } = options
  options.rawSourceContentRef.current = activeTabContent
  const sourceContent = entryContent ? entryContent(activeTabContent, activeTabPath) : activeTabContent
  const serializeRichEditorContent = options.flushPendingEditorChangeRef?.current?.() ?? true
  const syncedContent = syncActiveTabIntoRawBuffer({
    editor,
    activeTabPath,
    activeTabContent: sourceContent,
    editorContentPath: options.editorContentPath,
    rawLatestContentRef: options.rawLatestContentRef,
    serializeRichEditorContent,
    vaultPath: options.vaultPath,
  })
  rawInitialContentRef.current = syncedContent ?? sourceContent
  const restoreTransition = restoreTransitionRef.current
  restoreTransition.rawRestore = buildPendingRawRestore({
    activeTabContent: sourceContent,
    activeTabPath,
    editor,
    restoreTransition,
    syncedContent,
  })
  restoreTransition.roundTripRawRestore = null
  options.setRawModeContentOverride(buildPendingRawExitContent(activeTabPath, syncedContent))
  clearTableResizeState(editor)
  return true
}

function useHandleFlushPending(options: FlushPendingOptions) {
  const {
    editor,
    activeTabPath,
    activeTabContent,
    entryContent,
    editorContentPath,
    rawInitialContentRef,
    rawLatestContentRef,
    rawSourceContentRef,
    flushPendingEditorChangeRef,
    restoreTransitionRef,
    setRawModeContentOverride,
    vaultPath,
  } = options
  return useCallback(async () => flushPendingIntoRawBuffer({
    editor,
    activeTabPath,
    activeTabContent,
    entryContent,
    editorContentPath,
    rawInitialContentRef,
    rawLatestContentRef,
    rawSourceContentRef,
    flushPendingEditorChangeRef,
    restoreTransitionRef,
    setRawModeContentOverride,
    vaultPath,
  }), [
    activeTabContent,
    activeTabPath,
    editor,
    editorContentPath,
    entryContent,
    flushPendingEditorChangeRef,
    restoreTransitionRef,
    rawInitialContentRef,
    rawLatestContentRef,
    rawSourceContentRef,
    setRawModeContentOverride,
    vaultPath,
  ])
}

function useHandleBeforeRawEnd(options: {
  activeTabPath: string | null
  activeTabContent: string | null
  onContentChange?: (path: string, content: string) => void
  rawInitialContentRef: React.MutableRefObject<string | null>
  rawBufferPathRef: React.MutableRefObject<string | null>
  rawLatestContentRef: React.MutableRefObject<string | null>
  rawSourceContentRef: React.MutableRefObject<string | null>
  restoreTransitionRef: React.MutableRefObject<EditorModeRestoreTransition>
  setPendingRawExitContent: React.Dispatch<React.SetStateAction<PendingRawExitContent | null>>
  setRawModeContentOverride: React.Dispatch<React.SetStateAction<PendingRawExitContent | null>>
}) {
  const {
    activeTabPath,
    activeTabContent,
    onContentChange,
    rawInitialContentRef,
    rawBufferPathRef,
    rawLatestContentRef,
    rawSourceContentRef,
    restoreTransitionRef,
    setPendingRawExitContent,
    setRawModeContentOverride,
  } = options
  return useCallback(() => {
    const restoreTransition = restoreTransitionRef.current
    restoreTransition.roundTripRawRestore = capturePendingRoundTripRawRestore(activeTabPath)
    restoreTransition.richRestore = captureRawEditorPositionSnapshot(document)
    restoreTransition.rawRestore = null
    setPendingRawExitContent(
      rememberPendingRawExitContent({
      activeTabPath,
      activeTabContent,
      rawInitialContent: rawInitialContentRef.current,
      rawLatestContentRef,
      onContentChange,
      }),
    )
    setRawModeContentOverride(null)
    resetRawBufferState({
      rawInitialContentRef,
      rawBufferPathRef,
      rawLatestContentRef,
      rawSourceContentRef,
    })
  }, [
    activeTabContent,
    activeTabPath,
    onContentChange,
    restoreTransitionRef,
    rawInitialContentRef,
    rawBufferPathRef,
    rawLatestContentRef,
    rawSourceContentRef,
    setPendingRawExitContent,
    setRawModeContentOverride,
  ])
}

function useSyncRawModeContentOverride({
  activeTabContent,
  activeTabPath,
  rawSourceContentRef,
  setRawModeContentOverride,
}: {
  activeTabContent: string | null
  activeTabPath: string | null
  rawSourceContentRef: React.MutableRefObject<string | null>
  setRawModeContentOverride: React.Dispatch<React.SetStateAction<PendingRawExitContent | null>>
}) {
  useLayoutEffect(() => {
    if (!activeTabPath || activeTabContent === null) return
    if (rawSourceContentRef.current === null || activeTabContent === rawSourceContentRef.current) return
    const nextContent = activeTabContent

    setRawModeContentOverride((current) => {
      if (!current) return current
      if (current.path !== activeTabPath || current.content === nextContent) return current
      return { path: activeTabPath, content: nextContent }
    })
  }, [activeTabContent, activeTabPath, rawSourceContentRef, setRawModeContentOverride])
}

export type RawModeWithFlushOptions = {
  editor: ReturnType<typeof useCreateBlockNote>
  activeTabPath: string | null
  activeTabContent: string | null
  onContentChange?: (path: string, content: string) => void
  vaultPath?: string
  flushPendingEditorChangeRef?: React.MutableRefObject<(() => boolean) | null>
  entryContent?: RawEntryContent
}

type SetPendingRawExitContent = React.Dispatch<React.SetStateAction<PendingRawExitContent | null>>

function useRawBufferRefs() {
  const rawLatestContentRef = useRef<string | null>(null)
  const rawInitialContentRef = useRef<string | null>(null)
  const rawBufferPathRef = useRef<string | null>(null)
  const rawSourceContentRef = useRef<string | null>(null)
  const restoreTransitionRef = useRef(createEditorModeRestoreTransition())
  return {
    rawBufferPathRef,
    rawInitialContentRef,
    rawLatestContentRef,
    rawSourceContentRef,
    restoreTransitionRef,
  }
}

type RawBufferRefs = ReturnType<typeof useRawBufferRefs>

function useRawModeContentTransition() {
  const [contentTransition, setContentTransition] = useState(createRawModeContentTransition)
  const setPendingRawExitContent = useCallback<SetPendingRawExitContent>(
    (action) => {
      setContentTransition((transition) => withPendingRawExitContent(transition, action))
    },
    [],
  )
  const setRawModeContentOverride = useCallback<SetPendingRawExitContent>(
    (action) => {
      setContentTransition((transition) => withRawModeContentOverride(transition, action))
    },
    [],
  )
  return { contentTransition, setPendingRawExitContent, setRawModeContentOverride }
}

interface RawBufferSyncOptions {
  activeTabContent: string | null
  activeTabPath: string | null
  refs: RawBufferRefs
  setRawModeContentOverride: SetPendingRawExitContent
}

function useRawBufferSync({ activeTabContent, activeTabPath, refs, setRawModeContentOverride }: RawBufferSyncOptions) {
  useTrackRawBuffer({
    activeTabContent,
    activeTabPath,
    rawInitialContentRef: refs.rawInitialContentRef,
    rawBufferPathRef: refs.rawBufferPathRef,
    rawLatestContentRef: refs.rawLatestContentRef,
    rawSourceContentRef: refs.rawSourceContentRef,
  })
  useSyncRawModeContentOverride({
    activeTabContent,
    activeTabPath,
    rawSourceContentRef: refs.rawSourceContentRef,
    setRawModeContentOverride,
  })
}

interface RawModeHandlersOptions extends Omit<RawModeWithFlushOptions, 'activeTabContent'> {
  effectiveActiveTabContent: string | null
  editorContentPath: string | null
  refs: RawBufferRefs
  setPendingRawExitContent: SetPendingRawExitContent
  setRawModeContentOverride: SetPendingRawExitContent
}

function useRawModeHandlers({
  editor,
  activeTabPath,
  effectiveActiveTabContent,
  editorContentPath,
  onContentChange,
  refs,
  setPendingRawExitContent,
  setRawModeContentOverride,
  vaultPath,
  flushPendingEditorChangeRef,
  entryContent,
}: RawModeHandlersOptions) {
  const handleFlushPending = useHandleFlushPending({
    editor,
    activeTabPath,
    activeTabContent: effectiveActiveTabContent,
    editorContentPath,
    rawInitialContentRef: refs.rawInitialContentRef,
    rawLatestContentRef: refs.rawLatestContentRef,
    rawSourceContentRef: refs.rawSourceContentRef,
    flushPendingEditorChangeRef,
    restoreTransitionRef: refs.restoreTransitionRef,
    setRawModeContentOverride,
    vaultPath,
    entryContent,
  })
  const handleBeforeRawEnd = useHandleBeforeRawEnd({
    activeTabPath,
    activeTabContent: effectiveActiveTabContent,
    onContentChange,
    rawInitialContentRef: refs.rawInitialContentRef,
    rawBufferPathRef: refs.rawBufferPathRef,
    rawLatestContentRef: refs.rawLatestContentRef,
    rawSourceContentRef: refs.rawSourceContentRef,
    restoreTransitionRef: refs.restoreTransitionRef,
    setPendingRawExitContent,
    setRawModeContentOverride,
  })
  return { handleBeforeRawEnd, handleFlushPending }
}

function useRawModeToggle(options: RawModeHandlersOptions) {
  const { activeTabPath, editor, refs } = options
  const { handleBeforeRawEnd, handleFlushPending } = useRawModeHandlers(options)
  const { rawMode, handleToggleRaw } = useRawMode({
    activeTabPath,
    onFlushPending: handleFlushPending,
    onBeforeRawEnd: handleBeforeRawEnd,
  })
  useEditorModePositionSync({
    activeTabPath,
    editor,
    restoreTransitionRef: refs.restoreTransitionRef,
    rawMode,
  })
  return { rawMode, handleToggleRaw }
}

/**
 * `entryContent`, when given, turns the tab's content into the content the raw editor opens
 * on: a note bound to a live document takes its properties from the document.
 */
export function useRawModeWithFlush(options: RawModeWithFlushOptions) {
  const { activeTabContent, activeTabPath } = options
  const { path: editorContentPath } = useEditorContentPathSignal()
  const refs = useRawBufferRefs()
  const { contentTransition, setPendingRawExitContent, setRawModeContentOverride } = useRawModeContentTransition()
  const effectiveActiveTabContent = resolveActiveTabContent({
    activeTabContent,
    activeTabPath,
    pendingRawExitContent: contentTransition.pendingExitContent,
  })
  useRawBufferSync({ activeTabContent: effectiveActiveTabContent, activeTabPath, refs, setRawModeContentOverride })

  const { rawMode, handleToggleRaw } = useRawModeToggle({
    ...options,
    effectiveActiveTabContent,
    editorContentPath,
    refs,
    setPendingRawExitContent,
    setRawModeContentOverride,
  })

  return {
    rawMode,
    handleToggleRaw,
    rawLatestContentRef: refs.rawLatestContentRef,
    pendingRawExitContent: contentTransition.pendingExitContent,
    setPendingRawExitContent,
    rawModeContentOverride: contentTransition.rawModeContentOverride,
  }
}
