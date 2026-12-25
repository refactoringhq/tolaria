import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'

const MIN_POPOVER_WIDTH = 220

type HighlightDirection = 'next' | 'previous'

export type PropertySearchComboboxConfig<T> = {
  /** Must be referentially stable (e.g. wrapped in useCallback). */
  buildOptions: (query: string) => T[]
  initialIndex: (options: T[]) => number
  onSelect: (option: T) => void
  openKeys: ReadonlySet<string>
  /** Enter with no highlighted option picks `options.at(-1)` (the workspace picker's existing behavior). */
  enterSelectsWithoutHighlight?: boolean
}

export type PropertySearchComboboxState<T> = {
  config: PropertySearchComboboxConfig<T>
  open: boolean
  query: string
  options: T[]
  highlightedIndex: number
  setOpen: (open: boolean) => void
  setQuery: (query: string) => void
  setHighlightedIndex: (update: number | ((current: number) => number)) => void
  listboxId: string
  contentWidth: number
}

function stepHighlightedIndex(current: number, optionsLength: number, direction: HighlightDirection) {
  if (optionsLength === 0) return -1
  if (current < 0) return direction === 'next' ? 0 : optionsLength - 1
  return direction === 'next' ? (current + 1) % optionsLength : (current - 1 + optionsLength) % optionsLength
}

function usePopoverContentWidth(
  open: boolean,
  rootRef: RefObject<HTMLButtonElement | null>,
  inputRef: RefObject<HTMLInputElement | null>,
) {
  const [contentWidth, setContentWidth] = useState(MIN_POPOVER_WIDTH)

  useEffect(() => {
    if (!open) return

    const updateWidth = () => {
      const nextWidth = rootRef.current?.getBoundingClientRect().width ?? MIN_POPOVER_WIDTH
      setContentWidth(Math.max(nextWidth, MIN_POPOVER_WIDTH))
    }

    updateWidth()
    const frame = requestAnimationFrame(() => inputRef.current?.focus())
    window.addEventListener('resize', updateWidth)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', updateWidth)
    }
  }, [open, rootRef, inputRef])

  return contentWidth
}

/** Shared state for the searchable property-row comboboxes (type, workspace). */
export function usePropertySearchCombobox<T>(config: PropertySearchComboboxConfig<T>) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [highlightedIndex, setHighlightedIndex] = useState(-1)
  const rootRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const listboxId = useId()
  const contentWidth = usePopoverContentWidth(open, rootRef, inputRef)
  const { buildOptions } = config
  const options = useMemo(() => buildOptions(query), [buildOptions, query])

  const state: PropertySearchComboboxState<T> = {
    config,
    open,
    query,
    options,
    highlightedIndex,
    setOpen,
    setQuery,
    setHighlightedIndex,
    listboxId,
    contentWidth,
  }
  return { state, rootRef, inputRef, listRef }
}

function openCombobox<T>(state: PropertySearchComboboxState<T>) {
  const nextOptions = state.config.buildOptions('')
  state.setQuery('')
  state.setHighlightedIndex(state.config.initialIndex(nextOptions))
  state.setOpen(true)
}

function closeCombobox<T>(state: PropertySearchComboboxState<T>) {
  state.setOpen(false)
  state.setQuery('')
  state.setHighlightedIndex(-1)
}

export function selectComboboxOption<T>(state: PropertySearchComboboxState<T>, option: T) {
  state.config.onSelect(option)
  closeCombobox(state)
}

export function handleComboboxOpenChange<T>(state: PropertySearchComboboxState<T>, nextOpen: boolean) {
  if (nextOpen) {
    openCombobox(state)
    return
  }
  closeCombobox(state)
}

function scrollHighlightedOptionIntoView(listRef: RefObject<HTMLDivElement | null>, index: number) {
  if (index < 0) return
  listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"]`)?.scrollIntoView({ block: 'nearest' })
}

type ListRef = RefObject<HTMLDivElement | null>

function moveHighlight<T>(state: PropertySearchComboboxState<T>, listRef: ListRef, direction: HighlightDirection) {
  state.setHighlightedIndex((current) => {
    const nextIndex = stepHighlightedIndex(current, state.options.length, direction)
    scrollHighlightedOptionIntoView(listRef, nextIndex)
    return nextIndex
  })
}

export function handleComboboxTriggerKeyDown<T>(
  state: PropertySearchComboboxState<T>,
  event: KeyboardEvent<HTMLButtonElement>,
) {
  if (!state.config.openKeys.has(event.key)) return
  event.preventDefault()
  openCombobox(state)
}

export function handleComboboxSearchChange<T>(state: PropertySearchComboboxState<T>, nextQuery: string) {
  const nextOptions = state.config.buildOptions(nextQuery)
  state.setQuery(nextQuery)
  state.setHighlightedIndex(nextOptions.length > 0 ? 0 : -1)
}

function selectHighlightedOption<T>(state: PropertySearchComboboxState<T>, event: KeyboardEvent<HTMLInputElement>) {
  if (state.highlightedIndex < 0 && !state.config.enterSelectsWithoutHighlight) return
  const highlighted = state.options.at(state.highlightedIndex)
  if (highlighted === undefined) return
  event.preventDefault()
  selectComboboxOption(state, highlighted)
}

type SearchKeyHandler = <T>(
  state: PropertySearchComboboxState<T>,
  event: KeyboardEvent<HTMLInputElement>,
  listRef: ListRef,
) => void

const SEARCH_KEY_HANDLERS = new Map<string, SearchKeyHandler>([
  [
    'ArrowDown',
    (state, event, listRef) => {
      event.preventDefault()
      moveHighlight(state, listRef, 'next')
    },
  ],
  [
    'ArrowUp',
    (state, event, listRef) => {
      event.preventDefault()
      moveHighlight(state, listRef, 'previous')
    },
  ],
  ['Enter', selectHighlightedOption],
  [
    'Escape',
    (state, event) => {
      event.preventDefault()
      closeCombobox(state)
    },
  ],
])

export function handleComboboxSearchKeyDown<T>(
  state: PropertySearchComboboxState<T>,
  event: KeyboardEvent<HTMLInputElement>,
  listRef: ListRef,
) {
  SEARCH_KEY_HANDLERS.get(event.key)?.(state, event, listRef)
}
