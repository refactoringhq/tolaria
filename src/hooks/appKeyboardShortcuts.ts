import { mayRunCommand } from '../lib/sharing/changingCommands'
import { isCommandFor } from '../lib/sharing/sharedNotesCommands'
import { getSharedNotesReader } from '../lib/sharing/sharedNotesReader'
import { changeRights, getVaultAccess } from '../lib/sharing/vaultAccess'
import { trackEvent } from '../lib/telemetry'
import { isEditingSurfaceFocused } from '../utils/editingSurfaceFocus'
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
  APP_COMMAND_IDS.viewGoBack,
  APP_COMMAND_IDS.viewGoForward,
])

function isTextInputFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return false
  if (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA') return true
  return active.isContentEditable || active.closest('[contenteditable="true"]') !== null
}

function shouldFocusedTextOwnCommand(commandId: AppCommandId, key: string): boolean {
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

function isEditorFindScopeFocused(): boolean {
  const active = document.activeElement
  if (!(active instanceof HTMLElement)) return false
  return active.closest('[data-editor-find-scope="true"]') !== null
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

function activateRichEditorCreateLink(): boolean {
  const button = document.querySelector<HTMLButtonElement>('[data-test="createLink"]')
  if (!button) return false
  button.click()
  return true
}

function handleRichEditorCreateLinkShortcut(event: KeyboardEvent): boolean {
  if (!hasActiveRichEditorTextSelection()) return false
  if (activateRichEditorCreateLink()) {
    event.preventDefault()
    event.stopPropagation()
  }
  return true
}

/** False for what whoever reads here doesn't have: the notes are someone else's, or can only be read. */
function isAvailable(actions: KeyboardActions, commandId: AppCommandId): boolean {
  if (!isCommandFor(getSharedNotesReader(), commandId)) return false
  return mayRunCommand(changeRights(getVaultAccess(), actions.activeTabPathRef.current), commandId)
}

function availableCommandIdForEvent(actions: KeyboardActions, event: KeyboardEvent): AppCommandId | null {
  const commandId = findShortcutCommandIdForEvent(event)
  return commandId !== null && isAvailable(actions, commandId) ? commandId : null
}

export function handleAppKeyboardEvent(actions: KeyboardActions, event: KeyboardEvent) {
  const commandId = availableCommandIdForEvent(actions, event)
  if (commandId === null) return
  if (commandId === APP_COMMAND_IDS.editFindInNote && !isEditorFindScopeFocused()) return
  if (
    commandId === APP_COMMAND_IDS.viewCommandPalette
    && handleRichEditorCreateLinkShortcut(event)
  ) return

  if (handleFocusedTextCommand(event, commandId)) return

  event.preventDefault()
  if (commandId === APP_COMMAND_IDS.editFindInVault) {
    trackEvent('search_used')
  }
  executeAppCommand(commandId, actions, 'renderer-keyboard')
}
