import { EditorView } from '@codemirror/view'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { setEditorFindHighlight } from '../extensions/editorFindHighlight'
import type { AppLocale } from '../lib/i18n'
import {
  buildEditorFindReplacementChange,
  buildEditorFindReplacementChanges,
  clampEditorFindIndex,
  type EditorFindMatch,
  type EditorFindOptions,
  findEditorMatches,
  nextEditorFindIndex,
} from '../utils/editorFind'

export type { RawEditorFindRequest } from './rawEditorFindTypes'

import { EditorFindBarView } from './EditorFindBarView'
import type { EditorFindRequest } from './editorFindTypes'
import { editorFindStatusText } from './editorFindTypes'
import type { ActiveEditorFindMatchSelection, RawEditorFindBarProps, RawEditorFindController } from './rawEditorFindTypes'

function selectMatch(view: EditorView, match: EditorFindMatch, focusEditor: boolean): void {
  view.dispatch({
    selection: { anchor: match.from, head: match.to },
    effects: EditorView.scrollIntoView(match.from, { y: 'center' }),
  })
  if (focusEditor) view.focus()
}

function useRequestFocus({
  inputRef,
  onReplaceOpenChange,
  open,
  path,
  request,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>
  onReplaceOpenChange: (open: boolean) => void
  open: boolean
  path: string
  request?: EditorFindRequest | null
}) {
  useEffect(() => {
    if (!open || !request || request.path !== path) return
    if (request.replace) onReplaceOpenChange(true)

    const frameId = requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
    return () => cancelAnimationFrame(frameId)
  }, [inputRef, onReplaceOpenChange, open, path, request])
}

function closeRawEditorFind(onClose: () => void, viewRef: React.MutableRefObject<EditorView | null>): void {
  viewRef.current?.dispatch({ effects: setEditorFindHighlight.of(null) })
  onClose()
  requestAnimationFrame(() => viewRef.current?.focus())
}

function handleRawEditorFindKeyDown(
  event: React.KeyboardEvent<HTMLInputElement>,
  close: () => void,
  moveMatch: (direction: 1 | -1) => void,
): void {
  if (event.key === 'Escape') {
    event.preventDefault()
    close()
    return
  }
  if (event.key !== 'Enter') return

  event.preventDefault()
  moveMatch(event.shiftKey ? -1 : 1)
}

function useRequestedEditorFindMatchSelection(
  selection: ActiveEditorFindMatchSelection & { requestId: number },
): void {
  const { activeMatch, open, requestId, viewRef } = selection
  const handledRequestRef = useRef<number | null>(null)

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const highlight = open && activeMatch ? activeMatch : null
    view.dispatch({ effects: setEditorFindHighlight.of(highlight) })
  }, [activeMatch, open, viewRef])

  useEffect(() => () => {
    viewRef.current?.dispatch({ effects: setEditorFindHighlight.of(null) })
  }, [viewRef])

  useEffect(() => {
    if (!open) {
      handledRequestRef.current = null
      return
    }
    if (handledRequestRef.current === requestId) return

    handledRequestRef.current = requestId
    const view = viewRef.current
    if (!view || !activeMatch) return
    selectMatch(view, activeMatch, false)
  }, [activeMatch, open, requestId, viewRef])
}

function replaceCurrentEditorFindMatch({
  activeMatch,
  options,
  query,
  replacement,
  viewRef,
}: {
  activeMatch?: EditorFindMatch
  options: EditorFindOptions
  query: string
  replacement: string
  viewRef: React.MutableRefObject<EditorView | null>
}): void {
  const view = viewRef.current
  if (!view || !activeMatch) return

  const change = buildEditorFindReplacementChange(activeMatch, query, replacement, options)
  view.dispatch({
    changes: change,
    selection: {
      anchor: change.from,
      head: change.from + change.insert.length,
    },
    effects: EditorView.scrollIntoView(change.from, { y: 'center' }),
  })
  view.focus()
}

function replaceAllEditorFindMatches({
  matches,
  options,
  query,
  replacement,
  viewRef,
}: {
  matches: readonly EditorFindMatch[]
  options: EditorFindOptions
  query: string
  replacement: string
  viewRef: React.MutableRefObject<EditorView | null>
}): boolean {
  const view = viewRef.current
  if (!view || matches.length === 0) return false

  const changes = buildEditorFindReplacementChanges(matches, query, replacement, options)
  view.dispatch({ changes })
  view.focus()
  return true
}

function useEditorFindNavigation(
  matchCount: number,
  setActiveIndex: React.Dispatch<React.SetStateAction<number>>,
  requestSelection: () => void,
): { moveMatch: (direction: 1 | -1) => void; moveNext: () => void; movePrevious: () => void } {
  const moveMatch = useCallback((direction: 1 | -1) => {
    setActiveIndex((current) => nextEditorFindIndex(current, matchCount, direction))
    requestSelection()
  }, [matchCount, requestSelection, setActiveIndex])
  const movePrevious = useCallback(() => moveMatch(-1), [moveMatch])
  const moveNext = useCallback(() => moveMatch(1), [moveMatch])
  return { moveMatch, moveNext, movePrevious }
}

function useEditorFindOptionToggle(
  setOption: React.Dispatch<React.SetStateAction<boolean>>,
  requestSelection: () => void,
): () => void {
  return useCallback(() => {
    setOption((value) => !value)
    requestSelection()
  }, [requestSelection, setOption])
}

function useEditorFindState({
  activeIndex,
  doc,
  locale,
  options,
  query,
}: {
  activeIndex: number
  doc: string
  locale: AppLocale
  options: EditorFindOptions
  query: string
}) {
  const result = useMemo(() => findEditorMatches(doc, query, options), [doc, options, query])
  const currentIndex = clampEditorFindIndex(activeIndex, result.matches.length)
  return {
    activeMatch: result.matches.at(currentIndex),
    hasMatches: result.matches.length > 0 && !result.error,
    matches: result.matches,
    status: editorFindStatusText(locale, result.error, currentIndex, result.matches.length),
  }
}

function useRawEditorFindController(
  functionOptions: Omit<RawEditorFindBarProps, 'replaceOpen'>,
): RawEditorFindController {
  const { doc, locale = 'en', onClose, onReplaceOpenChange, open, path, request, viewRef } = functionOptions
  const inputRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [replacement, setReplacement] = useState('')
  const [regex, setRegex] = useState(false)
  const [caseSensitive, setCaseSensitive] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const [selectionRequestId, setSelectionRequestId] = useState(0)
  const options = useMemo<EditorFindOptions>(() => ({ caseSensitive, regex }), [caseSensitive, regex])
  const { activeMatch, hasMatches, matches, status } = useEditorFindState({ activeIndex, doc, locale, options, query })

  useRequestFocus({ inputRef, onReplaceOpenChange, open, path, request })

  useRequestedEditorFindMatchSelection({ activeMatch, open, requestId: selectionRequestId, viewRef })

  const requestSelection = useCallback(() => setSelectionRequestId((current) => current + 1), [])
  const { moveMatch, moveNext, movePrevious } = useEditorFindNavigation(matches.length, setActiveIndex, requestSelection)
  const handleFindChange = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    setQuery(event.target.value)
    setActiveIndex(0)
    requestSelection()
  }, [requestSelection])

  const close = useCallback(() => closeRawEditorFind(onClose, viewRef), [onClose, viewRef])

  const handleFindKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      handleRawEditorFindKeyDown(event, close, moveMatch)
    },
    [close, moveMatch],
  )

  const replaceCurrent = useCallback(() => {
    replaceCurrentEditorFindMatch({
      activeMatch,
      options,
      query,
      replacement,
      viewRef,
    })
  }, [activeMatch, options, query, replacement, viewRef])

  const replaceAll = useCallback(() => {
    if (
      replaceAllEditorFindMatches({
      matches,
      options,
      query,
      replacement,
      viewRef,
      })
    ) {
      setActiveIndex(0)
    }
  }, [matches, options, query, replacement, viewRef])
  const toggleCaseSensitive = useEditorFindOptionToggle(setCaseSensitive, requestSelection)
  const toggleRegex = useEditorFindOptionToggle(setRegex, requestSelection)

  return {
    caseSensitive,
    close,
    findInputRef: inputRef,
    handleFindChange,
    handleFindKeyDown,
    hasMatches,
    moveNext,
    movePrevious,
    query,
    regex,
    replaceAll,
    replaceCurrent,
    replacement,
    setReplacement,
    status,
    toggleCaseSensitive,
    toggleRegex,
  }
}

function RawEditorFindBarContent({
  controller,
  locale,
  onReplaceOpenChange,
  replaceOpen,
}: {
  controller: RawEditorFindController
  locale: AppLocale
  onReplaceOpenChange: (open: boolean) => void
  replaceOpen: boolean
}) {
  return (
    <EditorFindBarView
      controller={controller}
      id="raw-editor"
      inputRef={controller.findInputRef}
      locale={locale}
      onReplaceOpenChange={onReplaceOpenChange}
      replaceOpen={replaceOpen}
    />
  )
}

export function RawEditorFindBar(props: RawEditorFindBarProps) {
  const { locale = 'en', onReplaceOpenChange, open, replaceOpen } = props
  const barRef = useRef<HTMLDivElement>(null)
  const controller = useRawEditorFindController(props)
  const { close } = controller

  useEffect(() => {
    if (!open) return
    const bar = barRef.current
    if (!bar) return

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      close()
    }

    bar.addEventListener('keydown', handleKeyDown)
    return () => bar.removeEventListener('keydown', handleKeyDown)
  }, [close, open])

  if (!open) return null

  return (
    <div
      ref={barRef}
      className="flex shrink-0 flex-col gap-1.5 border-b px-3 py-2"
      data-testid="raw-editor-find-bar"
      style={{
        background: 'var(--surface-editor)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <RawEditorFindBarContent
        controller={controller}
        locale={locale}
        onReplaceOpenChange={onReplaceOpenChange}
        replaceOpen={replaceOpen}
      />
    </div>
  )
}
