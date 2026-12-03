import { useCallback, useEffect, useRef, useState } from 'react'
import type { VirtuosoHandle } from 'react-virtuoso'
import type { VaultEntry } from '../types'
import { logKeyboardNavigationTrace } from '../utils/noteOpenPerformance'
import { isMac } from '../utils/platform'
import {
  getItemIndex,
  isEditableElement,
  isInteractiveElement,
  isListActive,
  isNeighborhoodKey,
  isNestedInteractiveTarget,
  isPanelActive,
  isToggleSearchShortcut,
  moveHighlightIndex,
  resolveCurrentIndex,
  resolveHighlightedEntry,
  resolveHighlightedPath,
  shouldIgnoreListKeyboardEvent,
} from './noteListKeyboardUtils'

interface NoteListKeyboardOptions {
  items: VaultEntry[]
  selectedNotePath: string | null
  onOpen: (entry: VaultEntry) => void
  onEnterNeighborhood?: (entry: VaultEntry) => void | Promise<void>
  /** macOS Shift+arrow: selects notes instead of opening them. */
  onExtendSelection?: (from: VaultEntry, to: VaultEntry) => void
  onPrefetch?: (entry: VaultEntry) => void
  searchVisible?: boolean
  toggleSearch?: () => void
  enabled: boolean
}

function useKeyboardItemRefs(items: VaultEntry[], selectedNotePath: string | null) {
  const itemsRef = useRef(items)
  const selectedNotePathRef = useRef(selectedNotePath)

  useEffect(() => {
    itemsRef.current = items
    selectedNotePathRef.current = selectedNotePath
  }, [items, selectedNotePath])

  return { itemsRef, selectedNotePathRef }
}

function useHighlightedPath() {
  const [highlightedPathState, setHighlightedPath] = useState<string | null>(null)
  const highlightedPathRef = useRef<string | null>(null)

  const syncHighlightedPath = useCallback((nextPath: string | null) => {
    highlightedPathRef.current = nextPath
    setHighlightedPath(nextPath)
  }, [])

  return { highlightedPathRef, highlightedPathState, syncHighlightedPath }
}

function useSelectionSync(
  itemsRef: React.RefObject<VaultEntry[]>,
  selectedNotePathRef: React.RefObject<string | null>,
  syncHighlightedPath: (nextPath: string | null) => void,
) {
  return useCallback(() => {
    syncHighlightedPath(resolveHighlightedPath(itemsRef.current, selectedNotePathRef.current))
  }, [itemsRef, selectedNotePathRef, syncHighlightedPath])
}

interface ScheduledOpenState {
  entry: VaultEntry | null
  frameId: number | null
}

function cancelScheduledOpen(stateRef: React.RefObject<ScheduledOpenState>): void {
  const frameId = stateRef.current.frameId
  if (frameId !== null) cancelAnimationFrame(frameId)
  stateRef.current.entry = null
  stateRef.current.frameId = null
}

function flushScheduledOpen(
  stateRef: React.RefObject<ScheduledOpenState>,
  onOpen: (entry: VaultEntry) => void,
  entry?: VaultEntry,
): void {
  if (entry) stateRef.current.entry = entry
  const nextEntry = stateRef.current.entry
  if (!nextEntry) return

  if (stateRef.current.frameId !== null) cancelAnimationFrame(stateRef.current.frameId)
  stateRef.current.entry = null
  stateRef.current.frameId = null
  onOpen(nextEntry)
}

function scheduleOpenForNextFrame(
  stateRef: React.RefObject<ScheduledOpenState>,
  onOpen: (entry: VaultEntry) => void,
  entry: VaultEntry,
): void {
  stateRef.current.entry = entry
  if (stateRef.current.frameId !== null) return

  stateRef.current.frameId = requestAnimationFrame(() => {
    flushScheduledOpen(stateRef, onOpen)
  })
}

function useScheduledOpen(onOpen: (entry: VaultEntry) => void, enabled: boolean) {
  const stateRef = useRef<ScheduledOpenState>({ entry: null, frameId: null })

  const scheduleOpen = useCallback(
    (entry: VaultEntry) => {
    scheduleOpenForNextFrame(stateRef, onOpen, entry)
    },
    [onOpen],
  )

  const flushOpen = useCallback(
    (entry?: VaultEntry) => {
    flushScheduledOpen(stateRef, onOpen, entry)
    },
    [onOpen],
  )

  const cancelOpen = useCallback(() => {
    cancelScheduledOpen(stateRef)
  }, [])

  useEffect(() => {
    if (enabled) return
    cancelOpen()
  }, [cancelOpen, enabled])

  useEffect(() => cancelOpen, [cancelOpen])

  return { cancelOpen, flushOpen, scheduleOpen }
}

/** Grows the selection towards the next note instead of opening it. */
function extendHighlight(
  from: VaultEntry | undefined,
  to: VaultEntry,
  onExtendSelection: ((from: VaultEntry, to: VaultEntry) => void) | undefined,
): boolean {
  if (!onExtendSelection) return false
  onExtendSelection(from ?? to, to)
  return true
}

function useMoveHighlight({
  items,
  selectedNotePath,
  highlightedPathRef,
  syncHighlightedPath,
  virtuosoRef,
  onExtendSelection,
  onPrefetch,
  scheduleOpen,
}: {
  items: VaultEntry[]
  selectedNotePath: string | null
  highlightedPathRef: React.RefObject<string | null>
  syncHighlightedPath: (nextPath: string | null) => void
  virtuosoRef: React.RefObject<VirtuosoHandle | null>
  onExtendSelection?: (from: VaultEntry, to: VaultEntry) => void
  onPrefetch?: (entry: VaultEntry) => void
  scheduleOpen: (entry: VaultEntry) => void
}) {
  return useCallback(
    (direction: 1 | -1, extendSelection = false) => {
    const startedAt = performance.now()
    const currentIndex = resolveCurrentIndex(items, highlightedPathRef.current, selectedNotePath)
    const nextIndex = moveHighlightIndex(currentIndex, direction, items.length)
    const currentPath = highlightedPathRef.current ?? selectedNotePath
    const nextItem = items.at(nextIndex)
    if (!nextItem || nextItem.path === currentPath) return

    syncHighlightedPath(nextItem.path)
      virtuosoRef.current?.scrollIntoView({
        index: nextIndex,
        behavior: 'auto',
      })
    if (extendSelection && extendHighlight(items.at(currentIndex), nextItem, onExtendSelection)) return
    scheduleOpen(nextItem)
    onPrefetch?.(nextItem)
    logKeyboardNavigationTrace(direction === 1 ? 'down' : 'up', items.length, performance.now() - startedAt)
    },
    [highlightedPathRef, items, onExtendSelection, onPrefetch, scheduleOpen, selectedNotePath, syncHighlightedPath, virtuosoRef],
  )
}

function resolveEntryForActivation(
  items: VaultEntry[],
  highlightedPathRef: React.RefObject<string | null>,
): VaultEntry | undefined {
  return resolveHighlightedEntry(items, highlightedPathRef.current)
}

function handleNeighborhoodActivation(options: {
  event: Pick<KeyboardEvent, 'preventDefault'>
  items: VaultEntry[]
  highlightedPathRef: React.RefObject<string | null>
  cancelOpen: () => void
  onEnterNeighborhood?: (entry: VaultEntry) => void | Promise<void>
}): boolean {
  const { event, items, highlightedPathRef, cancelOpen, onEnterNeighborhood } = options

  const highlightedItem = resolveEntryForActivation(items, highlightedPathRef)
  if (!highlightedItem) return false

  event.preventDefault()
  cancelOpen()
  void onEnterNeighborhood?.(highlightedItem)
  return true
}

function handleArrowNavigation(
  event: Pick<KeyboardEvent, 'key' | 'preventDefault' | 'shiftKey'>,
  moveHighlight: (direction: 1 | -1, extendSelection?: boolean) => void,
): boolean {
  const extendSelection = event.shiftKey && isMac()
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    moveHighlight(1, extendSelection)
    return true
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    moveHighlight(-1, extendSelection)
    return true
  }

  return false
}

function handleHighlightedOpen(options: {
  event: Pick<KeyboardEvent, 'preventDefault'>
  items: VaultEntry[]
  highlightedPathRef: React.RefObject<string | null>
  flushOpen: (entry?: VaultEntry) => void
}): boolean {
  const { event, items, highlightedPathRef, flushOpen } = options

  const highlightedItem = resolveEntryForActivation(items, highlightedPathRef)
  if (!highlightedItem) return false

  event.preventDefault()
  flushOpen(highlightedItem)
  return true
}

function useProcessKeyDown(options: {
  enabled: boolean
  items: VaultEntry[]
  highlightedPathRef: React.RefObject<string | null>
  moveHighlight: (direction: 1 | -1, extendSelection?: boolean) => void
  flushOpen: (entry?: VaultEntry) => void
  cancelOpen: () => void
  onEnterNeighborhood?: (entry: VaultEntry) => void | Promise<void>
  onToggleSearchShortcut?: () => void
}) {
  const { enabled, items, highlightedPathRef, moveHighlight, flushOpen, cancelOpen, onEnterNeighborhood, onToggleSearchShortcut } = options
  return useCallback(
    (event: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'preventDefault'>) => {
    if (!enabled) return

    if (handleSearchShortcutEvent(event, onToggleSearchShortcut)) return
    if (items.length === 0) return
      if (
        handleNeighborhoodShortcutEvent({
      event,
      items,
      highlightedPathRef,
      cancelOpen,
      onEnterNeighborhood,
        })
      )
        return
    if (shouldIgnoreListKeyboardEvent(event)) return
    if (handleArrowNavigation(event, moveHighlight)) return

    handleEnterShortcutEvent(event, items, highlightedPathRef, flushOpen)
    },
    [
      cancelOpen,
      enabled,
      flushOpen,
      highlightedPathRef,
      items,
      moveHighlight,
      onEnterNeighborhood,
      onToggleSearchShortcut,
    ],
  )
}

function useFocusHandlers({
  containerRef,
  syncToCurrentSelection,
  syncHighlightedPath,
}: {
  containerRef: React.RefObject<HTMLDivElement | null>
  syncToCurrentSelection: () => void
  syncHighlightedPath: (nextPath: string | null) => void
}) {
  const handleFocus = useCallback(() => {
    syncToCurrentSelection()
  }, [syncToCurrentSelection])

  const handleBlur = useCallback(() => {
    syncHighlightedPath(null)
  }, [syncHighlightedPath])

  const focusList = useCallback(() => {
    const container = containerRef.current
    if (!container) return

    container.focus()
    requestAnimationFrame(() => {
      if (isListActive(containerRef.current)) syncToCurrentSelection()
    })
  }, [containerRef, syncToCurrentSelection])

  return { focusList, handleBlur, handleFocus }
}

function usePanelFocusState(panelRef: React.RefObject<HTMLDivElement | null>) {
  const [isPanelActiveState, setIsPanelActiveState] = useState(false)

  const syncPanelState = useCallback(() => {
    setIsPanelActiveState(isPanelActive(panelRef.current))
  }, [panelRef])

  const handlePanelFocusCapture = useCallback(() => {
    setIsPanelActiveState(true)
  }, [])

  const handlePanelBlurCapture = useCallback(() => {
    requestAnimationFrame(syncPanelState)
  }, [syncPanelState])

  return {
    handlePanelBlurCapture,
    handlePanelFocusCapture,
    isPanelActive: isPanelActiveState,
  }
}

function useGlobalKeyboardHandling({
  enabled,
  panelRef,
  containerRef,
  processKeyDown,
}: {
  enabled: boolean
  panelRef: React.RefObject<HTMLDivElement | null>
  containerRef: React.RefObject<HTMLDivElement | null>
  processKeyDown: (event: KeyboardEvent) => void
}) {
  const shouldSkipGlobalKeyDown = useCallback(
    (activeElement: Element | null) => {
    if (isEditableElement(activeElement)) return true
    // macOS lists only respond to the keyboard while they have focus.
    if (isMac() && !isListActive(containerRef.current)) return true
    return Boolean(
        activeElement !== containerRef.current &&
          containerRef.current?.contains(activeElement) &&
          isInteractiveElement(activeElement),
      )
    },
    [containerRef],
    )

  useEffect(() => {
    if (!enabled) return
    const handleWindowKeyDown = createGlobalKeyDownHandler(panelRef, shouldSkipGlobalKeyDown, processKeyDown)

    window.addEventListener('keydown', handleWindowKeyDown)
    return () => window.removeEventListener('keydown', handleWindowKeyDown)
  }, [enabled, panelRef, processKeyDown, shouldSkipGlobalKeyDown])
}

function useSearchToggleShortcut({
  toggleSearch,
  searchVisible,
  focusList,
}: {
  toggleSearch?: () => void
  searchVisible: boolean
  focusList: () => void
}) {
  return useCallback(() => {
    if (!toggleSearch) return

    toggleSearch()
    if (!searchVisible || isMac()) return

    requestAnimationFrame(() => {
      focusList()
    })
  }, [focusList, searchVisible, toggleSearch])
}

function useDirectKeyDownHandler(processKeyDown: (event: React.KeyboardEvent) => void) {
  return useCallback(
    (event: React.KeyboardEvent) => {
    if (isNestedInteractiveTarget(event.target, event.currentTarget)) return
    processKeyDown(event)
    },
    [processKeyDown],
  )
}

function resolveStableHighlightedPath(items: VaultEntry[], highlightedPathState: string | null): string | null {
  return getItemIndex(items).entryByPath.has(highlightedPathState ?? '') ? highlightedPathState : null
}

function handleSearchShortcutEvent(
  event: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'preventDefault'>,
  onToggleSearchShortcut?: () => void,
): boolean {
  if (!isToggleSearchShortcut(event) || !onToggleSearchShortcut) return false
  event.preventDefault()
  onToggleSearchShortcut()
  return true
}

function handleNeighborhoodShortcutEvent(options: {
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'preventDefault'>
  items: VaultEntry[]
  highlightedPathRef: React.RefObject<string | null>
  cancelOpen: () => void
  onEnterNeighborhood?: (entry: VaultEntry) => void | Promise<void>
}): boolean {
  const { event, items, highlightedPathRef, cancelOpen, onEnterNeighborhood } = options

  if (!isNeighborhoodKey(event)) return false
  handleNeighborhoodActivation({
    event,
    items,
    highlightedPathRef,
    cancelOpen,
    onEnterNeighborhood,
  })
  return true
}

function handleEnterShortcutEvent(
  event: Pick<KeyboardEvent, 'key' | 'preventDefault'>,
  items: VaultEntry[],
  highlightedPathRef: React.RefObject<string | null>,
  flushOpen: (entry?: VaultEntry) => void,
) {
  if (event.key !== 'Enter') return
  handleHighlightedOpen({
    event,
    items,
    highlightedPathRef,
    flushOpen,
  })
}

function createGlobalKeyDownHandler(
  panelRef: React.RefObject<HTMLDivElement | null>,
  shouldSkipGlobalKeyDown: (activeElement: Element | null) => boolean,
  processKeyDown: (event: KeyboardEvent) => void,
) {
  return (event: KeyboardEvent) => {
    if (event.defaultPrevented) return
    if (isToggleSearchShortcut(event) && isPanelActive(panelRef.current)) {
      processKeyDown(event)
      return
    }
    if (shouldSkipGlobalKeyDown(document.activeElement)) return
    processKeyDown(event)
  }
}

function useKeyboardFocus(options: NoteListKeyboardOptions, syncHighlightedPath: (path: string | null) => void) {
  const { items, selectedNotePath, searchVisible = false, toggleSearch } = options
  const panelRef = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const { itemsRef, selectedNotePathRef } = useKeyboardItemRefs(items, selectedNotePath)
  const syncToCurrentSelection = useSelectionSync(itemsRef, selectedNotePathRef, syncHighlightedPath)
  const handlers = useFocusHandlers({ containerRef, syncToCurrentSelection, syncHighlightedPath })
  const panelFocus = usePanelFocusState(panelRef)
  const toggleSearchShortcut = useSearchToggleShortcut({ focusList: handlers.focusList, searchVisible, toggleSearch })
  return { panelRef, containerRef, syncToCurrentSelection, handlers, panelFocus, toggleSearchShortcut }
}

function useSyncKeyboardSelection(
  selectedNotePath: string | null,
  cancelOpen: () => void,
  { containerRef, syncToCurrentSelection }: ReturnType<typeof useKeyboardFocus>,
): void {
  useEffect(() => {
    cancelOpen()
    if (selectedNotePath && isListActive(containerRef.current)) syncToCurrentSelection()
  }, [cancelOpen, containerRef, selectedNotePath, syncToCurrentSelection])
}

export function useNoteListKeyboard(options: NoteListKeyboardOptions) {
  const { items, selectedNotePath, onOpen, onEnterNeighborhood, onExtendSelection, onPrefetch, enabled } = options
  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const { highlightedPathRef, highlightedPathState, syncHighlightedPath } = useHighlightedPath()
  const focus = useKeyboardFocus(options, syncHighlightedPath)
  const { cancelOpen, flushOpen, scheduleOpen } = useScheduledOpen(onOpen, enabled)
  const moveHighlight = useMoveHighlight({
    items,
    selectedNotePath,
    highlightedPathRef,
    syncHighlightedPath,
    virtuosoRef,
    onExtendSelection,
    onPrefetch,
    scheduleOpen,
  })
  const processKeyDown = useProcessKeyDown({
    enabled,
    items,
    highlightedPathRef,
    moveHighlight,
    flushOpen,
    cancelOpen,
    onEnterNeighborhood,
    onToggleSearchShortcut: focus.toggleSearchShortcut,
  })
  const handleKeyDown = useDirectKeyDownHandler(processKeyDown)
  const { panelRef, containerRef, handlers, panelFocus, toggleSearchShortcut } = focus
  useGlobalKeyboardHandling({ enabled, panelRef, containerRef, processKeyDown })
  useSyncKeyboardSelection(selectedNotePath, cancelOpen, focus)

  return {
    ...handlers,
    ...panelFocus,
    containerRef,
    highlightedPath: resolveStableHighlightedPath(items, highlightedPathState),
    handleKeyDown,
    panelRef,
    toggleSearchShortcut,
    virtuosoRef,
  }
}
