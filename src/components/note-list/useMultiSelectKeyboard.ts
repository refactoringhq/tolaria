import { useEffect } from 'react'
import type { RefObject } from 'react'
import type { MultiSelectState } from '../../hooks/useMultiSelect'
import { hasCommandModifier } from '../../utils/commandModifier'
import { isEditingSurfaceFocused } from '../../utils/editingSurfaceFocus'
import { isMac } from '../../utils/platform'

interface UseMultiSelectKeyboardOptions {
  multiSelect: MultiSelectState
  isEntityView: boolean
  containerRef: RefObject<HTMLElement | null>
  onBulkOrganize?: () => void
  onBulkDelete?: () => void
  enableActionShortcuts?: boolean
}

function isInputHtmlElementFocused(): boolean {
  const activeHTMLElement = document.activeElement
  if (!(activeHTMLElement instanceof HTMLElement)) return false

  return activeHTMLElement.tagName === 'INPUT'
    || activeHTMLElement.tagName === 'TEXTAREA'
    || activeHTMLElement.isContentEditable
}

function isFocusOwnedByEditor(): boolean {
  return isInputHtmlElementFocused() || isEditingSurfaceFocused()
}

function clearSelectionOnEscape(event: KeyboardEvent, multiSelect: MultiSelectState) {
  if (event.key !== 'Escape' || !multiSelect.isMultiSelecting) return
  event.preventDefault()
  multiSelect.clear()
}

function noteListHasFocus(containerRef: RefObject<HTMLElement | null>): boolean {
  const container = containerRef.current
  return container?.contains(document.activeElement) ?? false
}

// Cmd+A belongs to whatever has focus: only a focused note list selects its notes (TOL-495).
function canSelectVisibleNotes(
  event: KeyboardEvent,
  options: Pick<UseMultiSelectKeyboardOptions, 'isEntityView' | 'containerRef'>,
): boolean {
  return event.key === 'a'
    && hasCommandModifier(event)
    && !options.isEntityView
    && !isInputHtmlElementFocused()
    && noteListHasFocus(options.containerRef)
}

function selectVisibleNotes(
  event: KeyboardEvent,
  options: Pick<UseMultiSelectKeyboardOptions, 'multiSelect' | 'isEntityView' | 'containerRef'>,
) {
  if (!canSelectVisibleNotes(event, options)) return
  event.preventDefault()
  options.multiSelect.selectAll()
}

function canRunBulkShortcut(
  event: KeyboardEvent,
  options: Pick<UseMultiSelectKeyboardOptions, 'multiSelect' | 'enableActionShortcuts'>,
): boolean {
  return Boolean(
    options.enableActionShortcuts
    && !event.defaultPrevented
    && options.multiSelect.isMultiSelecting
    && !isFocusOwnedByEditor(),
  )
}

/** ⌃⌘E on macOS, where ⌘E uses the selection for Find. */
function hasOrganizeModifiers(event: KeyboardEvent): boolean {
  return isMac() ? event.ctrlKey && event.metaKey : hasCommandModifier(event)
}

function isOrganizeShortcut(event: KeyboardEvent, onBulkOrganize: (() => void) | undefined): onBulkOrganize is () => void {
  return event.key === 'e' && hasOrganizeModifiers(event) && !!onBulkOrganize
}

function isDeleteShortcut(event: KeyboardEvent, onBulkDelete: (() => void) | undefined): onBulkDelete is () => void {
  return (event.key === 'Backspace' || event.key === 'Delete') && hasCommandModifier(event) && !!onBulkDelete
}

function runBulkShortcut(
  event: KeyboardEvent,
  options: Pick<UseMultiSelectKeyboardOptions, 'multiSelect' | 'onBulkOrganize' | 'onBulkDelete' | 'enableActionShortcuts'>,
) {
  if (!canRunBulkShortcut(event, options)) return

  if (isOrganizeShortcut(event, options.onBulkOrganize)) {
    event.preventDefault()
    options.onBulkOrganize()
    return
  }

  if (!isDeleteShortcut(event, options.onBulkDelete)) return

  event.preventDefault()
  options.onBulkDelete()
}

export function useMultiSelectKeyboard(options: UseMultiSelectKeyboardOptions) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      clearSelectionOnEscape(event, options.multiSelect)
      selectVisibleNotes(event, options)
      runBulkShortcut(event, options)
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [options])
}
