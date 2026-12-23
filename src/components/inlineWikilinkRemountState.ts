import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { InlineSelectionRange } from './inlineWikilinkDom'

const CARET_SCROLL_MARGIN_PX = 4

function selectedCaretRect(): DOMRect | null {
  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  const caretRect = rangeRect(range)
  if (caretRect && !isEmptyRect(caretRect)) return caretRect
  // WebKit reports an empty rect for a collapsed caret, so measure the character before it.
  return precedingCharacterRect(range) ?? caretRect
}

function rangeRect(range: Range): DOMRect | null {
  return lastRangeRect(range) ?? boundingRangeRect(range)
}

function isEmptyRect(domRect: DOMRect): boolean {
  return domRect.width === 0 && domRect.height === 0
}

function precedingCharacterRect(range: Range): DOMRect | null {
  const { startContainer, startOffset } = range
  if (!range.collapsed || startContainer.nodeType !== Node.TEXT_NODE || startOffset === 0) return null
  const characterRange = document.createRange()
  characterRange.setStart(startContainer, startOffset - 1)
  characterRange.setEnd(startContainer, startOffset)
  return rangeRect(characterRange)
}

function lastRangeRect(range: Range): DOMRect | null {
  if (typeof range.getClientRects !== 'function') return null
  const clientRects = Array.from(range.getClientRects())
  const lastClientRect = clientRects.at(-1)
  return lastClientRect ?? null
}

function boundingRangeRect(range: Range): DOMRect | null {
  if (typeof range.getBoundingClientRect !== 'function') return null
  return range.getBoundingClientRect()
}

function scrollCaretIntoView(editor: HTMLDivElement) {
  const editorRect = editor.getBoundingClientRect()
  if (editorRect.bottom <= editorRect.top) return

  const caretRect = selectedCaretRect()
  if (!caretRect) return

  if (caretRect.bottom > editorRect.bottom) {
    editor.scrollTop += caretRect.bottom - editorRect.bottom + CARET_SCROLL_MARGIN_PX
    return
  }

  if (caretRect.top < editorRect.top) {
    editor.scrollTop = Math.max(
      0,
      editor.scrollTop - (editorRect.top - caretRect.top + CARET_SCROLL_MARGIN_PX),
    )
  }
}

export function restorePendingRemountState(
  editor: HTMLDivElement | null,
  focusSelectionRange: (selectionRange: InlineSelectionRange) => void,
  pendingFocusRef: { current: InlineSelectionRange | null },
  pendingScrollTopRef: { current: number | null },
) {
  const target = pendingFocusRef.current
  const scrollTop = pendingScrollTopRef.current
  pendingFocusRef.current = null
  pendingScrollTopRef.current = null
  if (!target) return

  focusSelectionRange(target)
  if (!editor) return
  if (scrollTop !== null) editor.scrollTop = scrollTop
  scrollCaretIntoView(editor)
}

// Keeps the caret visible after an in-place edit (no remount) grows the draft.
export function useCaretScrollAfterEdit(editorRef: RefObject<HTMLDivElement | null>, value: string) {
  const pendingCaretScrollRef = useRef(false)
  useLayoutEffect(() => {
    void value
    if (!pendingCaretScrollRef.current) return
    pendingCaretScrollRef.current = false
    if (editorRef.current) scrollCaretIntoView(editorRef.current)
  }, [editorRef, value])
  return pendingCaretScrollRef
}
