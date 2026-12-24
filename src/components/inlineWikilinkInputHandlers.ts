import type { RefObject } from 'react'
import type { VaultEntry } from '../types'
import type { NoteReference } from '../utils/ai-context'
import { deleteInlineSelection, replaceInlineSelection, selectedInlineText } from './inlineWikilinkEdits'
import { extractInlineWikilinkReferences, type InlineWikilinkSegment } from './inlineWikilinkText'
import { extractDroppedPathText } from './inlineWikilinkDropText'
import { readSelectionRange, serializeInlineNode, type InlineSelectionRange } from './inlineWikilinkDom'
import { buildPendingPasteState, type PendingPasteState, shouldRecoverPendingPaste } from './inlineWikilinkPasteRecovery'
import { handleInlineWikilinkKeyDown } from './inlineWikilinkKeydown'
import { normalizeInlineWikilinkValue } from './inlineWikilinkTokens'
import { isInsertBeforeInput, isPlainTextBeforeInput } from './inlineWikilinkBeforeInput'
import {
  fullSelectionRange,
  isCommandBackspaceShortcut,
  isCompositionKeyboardEvent,
  isLineBreakShortcut,
  isNativeCompositionBeforeInput,
  isSelectAllShortcut,
} from './inlineWikilinkInputEvents'
import {
  containsUnsupportedInlineContent,
  deleteToLineStart,
  hasUnsupportedClipboardPayload,
  submitInlineValue,
} from './inlineWikilinkInputOperations'

export type InlineWikilinkRefs = {
  isComposingRef: RefObject<boolean>
  pendingPasteRef: RefObject<PendingPasteState | null>
  pendingCompositionInputRef: RefObject<boolean>
  handledFileDropRef: RefObject<boolean>
  pendingFocusAfterRemountRef: RefObject<InlineSelectionRange | null>
  pendingScrollTopAfterRemountRef: RefObject<number | null>
}

export type CompositionSettle = {
  clearCompositionSettleWindow: () => void
  hasPendingCompositionFlush: () => boolean
  isSettlingCompositionRef: RefObject<boolean>
  startCompositionSettleWindow: (onSettled: () => void) => void
}

export type InlineSuggestionControls = {
  suggestionsOpen: boolean
  cycleSuggestions: (direction: 1 | -1) => void
  selectCurrentSuggestion: () => void
}

/** Everything the inline editor's event handlers need from one render. */
export type InlineEditorContext = {
  value: string
  entries: VaultEntry[]
  disabled: boolean
  onChange: (value: string) => void
  onSubmit?: (text: string, references: NoteReference[]) => void
  submitOnEmpty: boolean
  references: NoteReference[]
  segments: InlineWikilinkSegment[]
  editorRef: RefObject<HTMLDivElement | null>
  selectionRange: InlineSelectionRange
  setSelectionRange: (range: InlineSelectionRange) => void
  focusSelectionRange: (range: InlineSelectionRange) => void
  refs: InlineWikilinkRefs
  settle: CompositionSettle
  rerender: () => void
  notifyUnsupportedPaste: () => void
  insertTransferText: (text: string, focusAfterInsert?: boolean) => void
  suggestions: InlineSuggestionControls
}

export type TextInsertionContext = Pick<
  InlineEditorContext,
  'value' | 'onChange' | 'editorRef' | 'selectionRange' | 'setSelectionRange' | 'refs' | 'rerender'
>

export type BeforeInputContext = Pick<
  InlineEditorContext,
  'disabled' | 'refs' | 'insertTransferText' | 'notifyUnsupportedPaste'
> & {
  isSettlingCompositionRef: RefObject<boolean>
}

type InlineEditState = {
  value: string
  selection: InlineSelectionRange
}

function commitEditState(ctx: InlineEditorContext, nextState: InlineEditState, focusSelection: InlineSelectionRange | null) {
  ctx.onChange(nextState.value)
  ctx.setSelectionRange(nextState.selection)
  ctx.refs.pendingFocusAfterRemountRef.current = focusSelection
  ctx.rerender()
}

function currentEditorSelection(ctx: Pick<InlineEditorContext, 'editorRef' | 'selectionRange'>): InlineSelectionRange {
  const editor = ctx.editorRef.current
  return editor ? readSelectionRange(editor) : ctx.selectionRange
}

function readEditorValue(editor: HTMLDivElement): string {
  return normalizeInlineWikilinkValue(serializeInlineNode(editor))
}

function readClampedEditorState(editor: HTMLDivElement): InlineEditState {
  const value = readEditorValue(editor)
  const selection = readSelectionRange(editor)
  return {
    value,
    selection: {
      start: Math.min(selection.start, value.length),
      end: Math.min(selection.end, value.length),
    },
  }
}

export function insertTextAtSelection(ctx: TextInsertionContext, text: string, focusAfterInsert = false) {
  const editor = ctx.editorRef.current
  const currentSelectionRange = editor && !focusAfterInsert ? readSelectionRange(editor) : ctx.selectionRange
  const nextState = replaceInlineSelection(ctx.value, currentSelectionRange, text)
  const shouldRestoreFocus = focusAfterInsert || document.activeElement === editor

  ctx.onChange(nextState.value)
  ctx.setSelectionRange(nextState.selection)
  ctx.refs.pendingFocusAfterRemountRef.current = shouldRestoreFocus ? nextState.selection : null
  ctx.refs.pendingScrollTopAfterRemountRef.current = editor?.scrollTop ?? null
  ctx.rerender()
}

function recoverUnsupportedMutation(ctx: InlineEditorContext) {
  ctx.refs.pendingCompositionInputRef.current = false
  ctx.refs.pendingPasteRef.current = null
  ctx.notifyUnsupportedPaste()
  ctx.rerender()
  ctx.setSelectionRange({ ...ctx.selectionRange })
}

function deleteContent(ctx: InlineEditorContext, direction: 'backward' | 'forward') {
  const nextState = deleteInlineSelection(ctx.value, ctx.selectionRange, ctx.segments, direction)
  if (!nextState) return
  ctx.onChange(nextState.value)
  ctx.setSelectionRange(nextState.selection)
}

function deleteContentToLineStart(ctx: InlineEditorContext, event: React.KeyboardEvent<HTMLDivElement>) {
  if (!isCommandBackspaceShortcut(event)) return false
  if (isCompositionKeyboardEvent(event, ctx.refs.isComposingRef.current)) return false

  const nextState = deleteToLineStart(ctx.value, currentEditorSelection(ctx))

  event.preventDefault()
  event.stopPropagation()

  if (nextState) commitEditState(ctx, nextState, nextState.selection)
  return true
}

function selectAllContent(ctx: InlineEditorContext) {
  const nextSelection = fullSelectionRange(ctx.value)
  ctx.setSelectionRange(nextSelection)
  ctx.focusSelectionRange(nextSelection)
}

export function cutSelectedContent(ctx: InlineEditorContext, event: React.ClipboardEvent<HTMLDivElement>) {
  if (ctx.disabled) return

  const currentSelectionRange = currentEditorSelection(ctx)
  const selectedText = selectedInlineText(ctx.value, currentSelectionRange)
  if (!selectedText) return

  event.preventDefault()
  event.clipboardData.setData('text/plain', normalizeInlineWikilinkValue(selectedText))

  const nextState = deleteInlineSelection(ctx.value, currentSelectionRange, ctx.segments, 'backward')
  if (nextState) commitEditState(ctx, nextState, nextState.selection)
}

function isIgnoredBeforeInput(ctx: BeforeInputContext, nativeEvent: InputEvent): boolean {
  if (ctx.disabled || !isInsertBeforeInput(nativeEvent)) return true
  return isNativeCompositionBeforeInput(
    nativeEvent,
    ctx.refs.isComposingRef.current,
    ctx.refs.pendingCompositionInputRef.current,
    ctx.isSettlingCompositionRef.current,
  )
}

function insertedBeforeInputText(nativeEvent: InputEvent): string | null {
  if (nativeEvent.inputType === 'insertLineBreak') return '\n'
  if (isPlainTextBeforeInput(nativeEvent)) return nativeEvent.data
  return null
}

function handleTransferBeforeInput(ctx: BeforeInputContext, nativeEvent: InputEvent) {
  const dataTransfer = nativeEvent.dataTransfer
  if (!dataTransfer || !hasUnsupportedClipboardPayload(dataTransfer)) return

  nativeEvent.preventDefault()
  if (nativeEvent.inputType !== 'insertFromDrop') {
    ctx.notifyUnsupportedPaste()
    return
  }
  if (ctx.refs.handledFileDropRef.current) {
    ctx.refs.handledFileDropRef.current = false
    return
  }

  const droppedPathText = extractDroppedPathText(dataTransfer)
  if (droppedPathText) ctx.insertTransferText(droppedPathText)
  else ctx.notifyUnsupportedPaste()
}

export function handleInlineBeforeInput(ctx: BeforeInputContext, nativeEvent: InputEvent) {
  if (isIgnoredBeforeInput(ctx, nativeEvent)) return

  const insertedText = insertedBeforeInputText(nativeEvent)
  if (insertedText !== null) {
    nativeEvent.preventDefault()
    ctx.insertTransferText(insertedText)
    return
  }

  handleTransferBeforeInput(ctx, nativeEvent)
}

export function handleInlineDrop(ctx: InlineEditorContext, event: React.DragEvent<HTMLDivElement>) {
  if (ctx.disabled) return
  if (!hasUnsupportedClipboardPayload(event.dataTransfer)) return

  ctx.refs.handledFileDropRef.current = true
  const droppedPathText = extractDroppedPathText(event.dataTransfer)
  event.preventDefault()

  if (!droppedPathText) {
    ctx.notifyUnsupportedPaste()
    return
  }

  ctx.insertTransferText(droppedPathText)
}

export function handleInlinePaste(ctx: InlineEditorContext, event: React.ClipboardEvent<HTMLDivElement>) {
  if (ctx.disabled) return

  if (hasUnsupportedClipboardPayload(event.clipboardData)) {
    event.preventDefault()
    ctx.notifyUnsupportedPaste()
    return
  }

  const pastedText = normalizeInlineWikilinkValue(event.clipboardData.getData('text/plain'))
  if (!pastedText) return

  const nextState = replaceInlineSelection(ctx.value, ctx.selectionRange, pastedText)
  ctx.refs.pendingPasteRef.current = buildPendingPasteState(ctx.value, ctx.selectionRange, pastedText)

  event.preventDefault()
  ctx.onChange(nextState.value)
  ctx.setSelectionRange(nextState.selection)
}

function recoverPendingPaste(ctx: InlineEditorContext, editor: HTMLDivElement): boolean {
  const pendingPaste = ctx.refs.pendingPasteRef.current
  if (!pendingPaste) return false

  const nextValue = readEditorValue(editor)
  ctx.refs.pendingPasteRef.current = null
  if (!shouldRecoverPendingPaste(nextValue, pendingPaste)) return false

  ctx.onChange(pendingPaste.expectedValue)
  ctx.rerender()
  ctx.setSelectionRange({ ...pendingPaste.expectedSelection })
  return true
}

function syncValueFromEditor(ctx: InlineEditorContext) {
  const editor = ctx.editorRef.current
  if (!editor) return
  if (containsUnsupportedInlineContent(editor)) {
    recoverUnsupportedMutation(ctx)
    return
  }
  if (recoverPendingPaste(ctx, editor)) return

  const nextState = readClampedEditorState(editor)
  commitEditState(ctx, nextState, document.activeElement === editor ? nextState.selection : null)
}

function isEditorFocused(ctx: InlineEditorContext, editor: HTMLDivElement): boolean {
  return document.activeElement === editor || document.activeElement === ctx.editorRef.current
}

function flushPendingCompositionInput(ctx: InlineEditorContext, compositionEditor?: HTMLDivElement | null) {
  if (ctx.refs.isComposingRef.current) return
  const hadPendingInput = ctx.refs.pendingCompositionInputRef.current
  ctx.refs.pendingCompositionInputRef.current = false

  const editor = compositionEditor ?? ctx.editorRef.current
  if (!editor) return

  if (containsUnsupportedInlineContent(editor)) {
    recoverUnsupportedMutation(ctx)
    return
  }

  const nextState = readClampedEditorState(editor)
  if (!hadPendingInput && nextState.value === ctx.value) return
  commitEditState(ctx, nextState, isEditorFocused(ctx, editor) ? nextState.selection : null)
}

export function handleInlineCompositionStart(ctx: InlineEditorContext) {
  ctx.settle.clearCompositionSettleWindow()
  ctx.refs.isComposingRef.current = true
}

export function handleInlineCompositionUpdate(ctx: InlineEditorContext) {
  ctx.refs.isComposingRef.current = true
}

export function handleInlineCompositionEnd(ctx: InlineEditorContext, compositionEditor: HTMLDivElement) {
  ctx.refs.isComposingRef.current = false
  ctx.settle.startCompositionSettleWindow(() => flushPendingCompositionInput(ctx, compositionEditor))
}

function shouldDeferInput(ctx: InlineEditorContext): boolean {
  if (ctx.refs.isComposingRef.current) return true
  return ctx.settle.isSettlingCompositionRef.current && ctx.settle.hasPendingCompositionFlush()
}

export function handleInlineInput(ctx: InlineEditorContext) {
  if (ctx.disabled) return

  if (shouldDeferInput(ctx)) {
    ctx.refs.pendingCompositionInputRef.current = true
    return
  }

  ctx.settle.clearCompositionSettleWindow()
  ctx.refs.pendingCompositionInputRef.current = false
  syncValueFromEditor(ctx)
}

function submitValue(ctx: InlineEditorContext) {
  const editor = ctx.editorRef.current
  const currentValue = editor ? readEditorValue(editor) : ctx.value
  const currentReferences =
    currentValue === ctx.value ? ctx.references : extractInlineWikilinkReferences(currentValue, ctx.entries)

  submitInlineValue({
    onSubmit: ctx.onSubmit,
    submitOnEmpty: ctx.submitOnEmpty,
    value: currentValue,
    references: currentReferences,
  })
}

function handleEditingShortcut(ctx: InlineEditorContext, event: React.KeyboardEvent<HTMLDivElement>): boolean {
  if (!ctx.disabled && isLineBreakShortcut(event, ctx.refs.isComposingRef.current)) {
    event.preventDefault()
    ctx.insertTransferText('\n')
    return true
  }

  if (isSelectAllShortcut(event)) {
    event.preventDefault()
    selectAllContent(ctx)
    return true
  }

  return !ctx.disabled && deleteContentToLineStart(ctx, event)
}

export function handleInlineKeyDown(ctx: InlineEditorContext, event: React.KeyboardEvent<HTMLDivElement>) {
  if (handleEditingShortcut(ctx, event)) return

  handleInlineWikilinkKeyDown({
    event,
    disabled: ctx.disabled,
    isComposing: ctx.refs.isComposingRef.current,
    suggestionsOpen: ctx.suggestions.suggestionsOpen,
    onCycleSuggestions: ctx.suggestions.cycleSuggestions,
    onSelectSuggestion: ctx.suggestions.selectCurrentSuggestion,
    onDeleteContent: (direction) => deleteContent(ctx, direction),
    canSubmit: ctx.onSubmit !== undefined,
    onSubmit: () => submitValue(ctx),
  })
}
