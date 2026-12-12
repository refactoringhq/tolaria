import { trackEvent } from '../lib/telemetry'
import { isEditingSurfaceFocused } from '../utils/editingSurfaceFocus'
import { isNoteListPanelFocused } from '../utils/noteListFocus'
import { isMac } from '../utils/platform'
import { activateRichEditorCreateLink } from '../utils/richEditorCreateLink'
import {
  APP_COMMAND_IDS,
  executeAppCommand,
  findShortcutCommandIdForEvent,
  recordSuppressedShortcutCommand,
  type AppCommandId,
  type AppCommandHandlers,
} from './appCommandDispatcher'

export type KeyboardActions = Pick<
  AppCommandHandlers,
  | 'onQuickOpen'
  | 'onCommandPalette'
  | 'onSearch'
  | 'onCreateNote'
  | 'onSave'
  | 'onUndo'
  | 'onRedo'
  | 'onFindInNote'
  | 'onReplaceInNote'
  | 'onExportNoteAsPdf'
  | 'onPastePlainText'
  | 'onOpenSettings'
  | 'onDeleteNote'
  | 'onArchiveNote'
  | 'onSetViewMode'
  | 'onZoomIn'
  | 'onZoomOut'
  | 'onZoomReset'
  | 'onGoBack'
  | 'onGoForward'
  | 'onToggleAIChat'
  | 'onToggleTableOfContents'
  | 'onToggleRawEditor'
  | 'onToggleInspector'
  | 'onToggleFavorite'
  | 'onToggleOrganized'
  | 'onOpenInNewWindow'
  | 'activeTabPathRef'
  | 'multiSelectionCommandRef'
> & {
  canUndo?: boolean
  canRedo?: boolean
}

const TEXT_EDITING_KEYS = new Set(['Backspace', 'Delete'])
const TEXT_EDITING_BLOCKED_COMMANDS = new Set<AppCommandId>([
  APP_COMMAND_IDS.editUndo,
  APP_COMMAND_IDS.editRedo,
])
const NAVIGATION_COMMANDS = new Set<AppCommandId>([
  APP_COMMAND_IDS.viewGoBack,
  APP_COMMAND_IDS.viewGoForward,
])

const FIND_IN_NOTE_COMMANDS = new Set<AppCommandId>([
  APP_COMMAND_IDS.editFindInNote,
  APP_COMMAND_IDS.editReplaceInNote,
])

function isTextInputFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return false
  if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') return true
  return active.isContentEditable || active.closest('[contenteditable="true"]') !== null
}

function shouldFocusedTextOwnCommand(commandId: AppCommandId, key: string): boolean {
  // ⌘[ and ⌘] don't move the text cursor, so on macOS they navigate from text too.
  if (NAVIGATION_COMMANDS.has(commandId)) return !isMac()
  return TEXT_EDITING_KEYS.has(key) || TEXT_EDITING_BLOCKED_COMMANDS.has(commandId)
}

function shouldFocusedElementOwnCommand(commandId: AppCommandId, key: string): boolean {
  if (isTextInputFocused()) return shouldFocusedTextOwnCommand(commandId, key)
  return TEXT_EDITING_KEYS.has(key) && isEditingSurfaceFocused()
}

function handleFocusedTextCommand(event: KeyboardEvent, commandId: AppCommandId): boolean {
  if (!shouldFocusedElementOwnCommand(commandId, event.key)) return false
  recordSuppressedShortcutCommand(commandId, 'renderer-keyboard')
  return true
}

/** Commands a focused surface handles itself on macOS, so the app must not run them too. */
const MACOS_SURFACE_OWNED_COMMANDS: ReadonlyArray<readonly [selector: string, commands: ReadonlySet<AppCommandId>]> = [
  ['.sheet-editor', new Set([APP_COMMAND_IDS.editUndo, APP_COMMAND_IDS.editRedo])],
  ['.cm-editor', NAVIGATION_COMMANDS],
  ['.tldraw-whiteboard', new Set([APP_COMMAND_IDS.noteToggleFavorite])],
]

function handleSurfaceOwnedCommand(commandId: AppCommandId): boolean {
  if (!isMac()) return false
  const active = document.activeElement
  const isOwned = MACOS_SURFACE_OWNED_COMMANDS.some(([selector, commands]) => (
    commands.has(commandId) && active?.closest(selector) != null
  ))
  if (isOwned) recordSuppressedShortcutCommand(commandId, 'renderer-keyboard')
  return isOwned
}

function isEditorFindScopeFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return false
  return active.closest('[data-editor-find-scope="true"]') !== null
}

/** macOS finds in the open note unless the note list or a dialog has focus. */
function shouldFindInNote(): boolean {
  if (isEditorFindScopeFocused()) return true
  return isMac() && !isNoteListPanelFocused() && !document.activeElement?.closest('[role="dialog"]')
}

function selectionBelongsToEditor(editor: Element, selection: Selection): boolean {
  const { anchorNode, focusNode } = selection
  if (!anchorNode || !focusNode) return false
  return editor.contains(anchorNode) && editor.contains(focusNode)
}

function activeRichEditor(): Element | null {
  const active = document.activeElement
  return active instanceof HTMLElement ? active.closest('.bn-editor') : null
}

function activeTextSelection(): Selection | null {
  const selection = window.getSelection()
  return selection && !selection.isCollapsed && selection.rangeCount > 0 ? selection : null
}

function hasActiveRichEditorTextSelection(): boolean {
  const editor = activeRichEditor()
  const selection = activeTextSelection()
  return Boolean(editor && selection && selectionBelongsToEditor(editor, selection))
}

function handleRichEditorCreateLinkShortcut(event: KeyboardEvent): boolean {
  if (isMac()) {
    // ⌘K always opens the palette. BlockNote's link button listens for it on the editor too.
    event.stopPropagation()
    return false
  }
  if (!hasActiveRichEditorTextSelection()) return false
  if (activateRichEditorCreateLink()) {
    event.preventDefault()
    event.stopPropagation()
  }
  return true
}

export function handleAppKeyboardEvent(actions: KeyboardActions, event: KeyboardEvent) {
  const commandId = findShortcutCommandIdForEvent(event)
  if (commandId === null) return
  if (FIND_IN_NOTE_COMMANDS.has(commandId) && !shouldFindInNote()) return
  if (
    commandId === APP_COMMAND_IDS.viewCommandPalette
    && handleRichEditorCreateLinkShortcut(event)
  ) return

  if (handleSurfaceOwnedCommand(commandId)) return
  if (handleFocusedTextCommand(event, commandId)) return

  event.preventDefault()
  if (commandId === APP_COMMAND_IDS.editFindInVault) {
    trackEvent('search_used')
  }
  executeAppCommand(commandId, actions, 'renderer-keyboard')
}
