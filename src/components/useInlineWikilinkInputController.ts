import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { VaultEntry } from '../types'
import type { NoteReference } from '../utils/ai-context'
import { buildTypeEntryMap } from '../utils/typeColors'
import {
  buildInlineWikilinkSegments,
  extractInlineWikilinkReferences,
  findActiveWikilinkQuery,
} from './inlineWikilinkText'
import { formatDroppedPathList } from './inlineWikilinkDropText'
import type { InlineSelectionRange } from './inlineWikilinkDom'
import type { PendingPasteState } from './inlineWikilinkPasteRecovery'
import { useInlineWikilinkSelection } from './useInlineWikilinkSelection'
import { useInlineWikilinkSuggestionsState } from './useInlineWikilinkSuggestionsState'
import { collapseSelectionRange } from './inlineWikilinkInputEvents'
import { restorePendingRemountState } from './inlineWikilinkRemountState'
import { useNativePathDrop } from './useNativePathDrop'
import {
  handleInlineBeforeInput,
  insertTextAtSelection,
  type InlineEditorContext,
  type InlineWikilinkRefs,
} from './inlineWikilinkInputHandlers'

export interface InlineWikilinkInputProps {
  entries: VaultEntry[]
  value: string
  onChange: (value: string) => void
  onSubmit?: (text: string, references: NoteReference[]) => void
  onUnsupportedPaste?: (message: string) => void
  submitOnEmpty?: boolean
  disabled?: boolean
  placeholder?: string
  placeholderClassName?: string
  inputRef?: React.RefObject<HTMLDivElement | null>
  dataTestId?: string
  editorClassName?: string
  editorStyle?: CSSProperties
  suggestionListVariant?: 'floating' | 'palette'
  suggestionEmptyLabel?: string
  paletteHeader?: ReactNode
  paletteEmptyState?: ReactNode
  paletteFooter?: ReactNode
}

export const UNSUPPORTED_INLINE_PASTE_MESSAGE = 'Only text paste is supported in the AI composer right now.'
const POST_COMPOSITION_TEXT_INPUT_SETTLE_MS = 120

function usePostCompositionTextInputSettle() {
  const isSettlingCompositionRef = useRef(false)
  const compositionSettleTimerRef = useRef<number | null>(null)
  const clearCompositionSettleWindow = useCallback(() => {
    isSettlingCompositionRef.current = false
    if (compositionSettleTimerRef.current === null) return

    window.clearTimeout(compositionSettleTimerRef.current)
    compositionSettleTimerRef.current = null
  }, [])
  const startCompositionSettleWindow = useCallback(
    (onSettled: () => void) => {
      clearCompositionSettleWindow()
      isSettlingCompositionRef.current = true
      compositionSettleTimerRef.current = window.setTimeout(() => {
        compositionSettleTimerRef.current = null
        onSettled()
      }, POST_COMPOSITION_TEXT_INPUT_SETTLE_MS)
    },
    [clearCompositionSettleWindow],
  )

  useLayoutEffect(() => () => clearCompositionSettleWindow(), [clearCompositionSettleWindow])

  return {
    clearCompositionSettleWindow,
    hasPendingCompositionFlush: () => compositionSettleTimerRef.current !== null,
    isSettlingCompositionRef,
    startCompositionSettleWindow,
  }
}

function useInlineWikilinkRefs(): InlineWikilinkRefs {
  const isComposingRef = useRef(false)
  const pendingPasteRef = useRef<PendingPasteState | null>(null)
  const pendingCompositionInputRef = useRef(false)
  const handledFileDropRef = useRef(false)
  const pendingFocusAfterRemountRef = useRef<InlineSelectionRange | null>(null)
  const pendingScrollTopAfterRemountRef = useRef<number | null>(null)
  return useMemo(
    () => ({
      isComposingRef,
      pendingPasteRef,
      pendingCompositionInputRef,
      handledFileDropRef,
      pendingFocusAfterRemountRef,
      pendingScrollTopAfterRemountRef,
    }),
    [],
  )
}

function useInlineWikilinkCore({ entries, value, onChange, inputRef }: InlineWikilinkInputProps) {
  const [renderVersion, forceRender] = useState(0)
  const refs = useInlineWikilinkRefs()
  const segments = useMemo(() => buildInlineWikilinkSegments(value, entries), [entries, value])
  const typeEntryMap = useMemo(() => buildTypeEntryMap(entries), [entries])
  const selection = useInlineWikilinkSelection({ value, onChange, inputRef, isComposingRef: refs.isComposingRef })
  const settle = usePostCompositionTextInputSettle()
  const rerender = useCallback(() => forceRender((current) => current + 1), [])
  const { editorRef, focusSelectionRange } = selection

  useLayoutEffect(() => {
    void renderVersion
    restorePendingRemountState(
      editorRef.current,
      focusSelectionRange,
      refs.pendingFocusAfterRemountRef,
      refs.pendingScrollTopAfterRemountRef,
    )
  }, [editorRef, focusSelectionRange, refs, renderVersion])

  return { renderVersion, rerender, refs, segments, typeEntryMap, selection, settle }
}

type InlineWikilinkCore = ReturnType<typeof useInlineWikilinkCore>

function useInlineWikilinkSuggestions({ entries, value, onChange }: InlineWikilinkInputProps, core: InlineWikilinkCore) {
  const { selectionRange, selectionIndex, setSelectionRange, focusSelectionRange } = core.selection
  const activeQuery = useMemo(
    () => (selectionRange.start === selectionRange.end ? findActiveWikilinkQuery(value, selectionIndex) : null),
    [selectionIndex, selectionRange.end, selectionRange.start, value],
  )
  const references = useMemo(() => extractInlineWikilinkReferences(value, entries), [entries, value])
  const suggestionsState = useInlineWikilinkSuggestionsState({
    activeQueryKey: activeQuery ? `${activeQuery.start}:${activeQuery.query}` : '',
    entries,
    query: activeQuery?.query ?? null,
    value,
    selectionIndex,
    onChange,
    onSelectionIndexChange: (nextSelectionIndex) => setSelectionRange(collapseSelectionRange(nextSelectionIndex)),
    focusSelectionAt: (nextSelectionIndex) => focusSelectionRange(collapseSelectionRange(nextSelectionIndex)),
  })
  return { references, suggestionsState }
}

function useInsertTransferText({ value, onChange }: InlineWikilinkInputProps, core: InlineWikilinkCore) {
  const { editorRef, selectionRange, setSelectionRange } = core.selection
  const { refs, rerender } = core
  return useCallback(
    (text: string, focusAfterInsert = false) =>
      insertTextAtSelection(
        { value, onChange, editorRef, selectionRange, setSelectionRange, refs, rerender },
        text,
        focusAfterInsert,
      ),
    [editorRef, onChange, selectionRange, setSelectionRange, value, refs, rerender],
  )
}

type TransferHandlers = {
  insertTransferText: (text: string, focusAfterInsert?: boolean) => void
  notifyUnsupportedPaste: () => void
}

function useBeforeInputListener(disabled: boolean, core: InlineWikilinkCore, handlers: TransferHandlers) {
  const { insertTransferText, notifyUnsupportedPaste } = handlers
  const { refs, renderVersion } = core
  const { editorRef } = core.selection
  const { isSettlingCompositionRef } = core.settle
  const handleBeforeInput = useCallback(
    (nativeEvent: InputEvent) =>
      handleInlineBeforeInput(
        { disabled, refs, isSettlingCompositionRef, insertTransferText, notifyUnsupportedPaste },
        nativeEvent,
      ),
    [disabled, insertTransferText, isSettlingCompositionRef, notifyUnsupportedPaste, refs],
  )

  useLayoutEffect(() => {
    void renderVersion
    const editor = editorRef.current
    if (!editor) return

    editor.addEventListener('beforeinput', handleBeforeInput as EventListener)
    return () => editor.removeEventListener('beforeinput', handleBeforeInput as EventListener)
  }, [editorRef, handleBeforeInput, renderVersion])
}

function useTransferHandlers(props: InlineWikilinkInputProps, core: InlineWikilinkCore): TransferHandlers {
  const { onUnsupportedPaste, disabled = false } = props
  const insertTransferText = useInsertTransferText(props, core)
  const notifyUnsupportedPaste = useCallback(
    () => onUnsupportedPaste?.(UNSUPPORTED_INLINE_PASTE_MESSAGE),
    [onUnsupportedPaste],
  )
  useNativePathDrop({
    targetRef: core.selection.editorRef,
    disabled,
    onPathDrop: (paths: string[]) => {
      const droppedPathText = formatDroppedPathList(paths)
      if (droppedPathText) insertTransferText(droppedPathText, true)
    },
  })
  const handlers = { insertTransferText, notifyUnsupportedPaste }
  useBeforeInputListener(disabled, core, handlers)
  return handlers
}

export function useInlineWikilinkInputController(props: InlineWikilinkInputProps) {
  const core = useInlineWikilinkCore(props)
  const { references, suggestionsState } = useInlineWikilinkSuggestions(props, core)
  const transfer = useTransferHandlers(props, core)
  const { selection } = core
  const { suggestions, selectSuggestion, selectedSuggestionIndex } = suggestionsState

  const ctx: InlineEditorContext = {
    value: props.value,
    entries: props.entries,
    disabled: props.disabled ?? false,
    onChange: props.onChange,
    onSubmit: props.onSubmit,
    submitOnEmpty: props.submitOnEmpty ?? false,
    references,
    segments: core.segments,
    editorRef: selection.editorRef,
    selectionRange: selection.selectionRange,
    setSelectionRange: selection.setSelectionRange,
    focusSelectionRange: selection.focusSelectionRange,
    refs: core.refs,
    settle: core.settle,
    rerender: core.rerender,
    ...transfer,
    suggestions: {
      suggestionsOpen: suggestions.length > 0,
      cycleSuggestions: suggestionsState.cycleSuggestions,
      selectCurrentSuggestion: () => selectSuggestion(selectedSuggestionIndex),
    },
  }

  return { ctx, core, suggestionsState }
}
