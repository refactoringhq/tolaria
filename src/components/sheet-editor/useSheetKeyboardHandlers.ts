import { useCallback } from 'react'
import type { Dispatch, KeyboardEvent as ReactKeyboardEvent, MutableRefObject, SetStateAction } from 'react'
import {
  clearSelectedRangeContents,
  dirtyRowsForSelectedRange,
} from '../../utils/sheetSelection'
import {
  dataEdgeCell,
  extendSelectionTo,
  scrollSheetToCell,
  selectionFocusCell,
} from '../../utils/sheetDataEdge'
import type { SheetContextMenuState } from '../../utils/sheetContextMenuState'
import {
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
} from '../../utils/sheetWorkbook'
import type { ScheduleSheetSerializeOptions, SheetWorkbookState } from './sheetEditorTypes'
import {
  focusWorkbookRoot,
  formulaInputFromTarget,
  isEditableTarget,
  isEditableWorkbookKeyboardTarget,
  isPlainCellClearKey,
  isPlainEnterKey,
  isSheetCellKeyboardTarget,
  isSpreadsheetKey,
  startCellEdit,
  type FormulaAutocompleteState,
  type SheetWikilinkAutocompleteState,
} from './sheetEditorHelpers'
import { canSheetClaimFocus } from './sheetEditorFocusOwnership'
import { handleSheetSelectAll } from './sheetSelectAll'
import { isMac } from '../../utils/platform'
import { hasCommandModifier } from '../../utils/commandModifier'

interface UseSheetKeyboardHandlersOptions {
  cancelScheduledSerialize: () => void
  captureSheetKeyboard: () => void
  commitExternalFormulaEditorInput: (input: HTMLInputElement | HTMLTextAreaElement | null) => boolean
  commitSheetTextInput: (input: HTMLInputElement | HTMLTextAreaElement | null) => boolean
  handleFormulaKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  handleWikilinkKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void
  refreshWorkbook: () => void
  releaseSheetKeyboard: () => void
  restoreSheetKeyboardFocus: () => void
  scheduleSelectionChromePatch: () => void
  scheduleSerialize: (options?: ScheduleSheetSerializeOptions) => void
  serializeCurrentWorkbook: (expectedGeneration?: number) => boolean
  setFormulaAutocomplete: Dispatch<SetStateAction<FormulaAutocompleteState | null>>
  setSheetContextMenu: Dispatch<SetStateAction<SheetContextMenuState | null>>
  setWikilinkAutocomplete: Dispatch<SetStateAction<SheetWikilinkAutocompleteState | null>>
  sheetElementRef: MutableRefObject<HTMLDivElement | null>
  sheetKeyboardCapturedRef: MutableRefObject<boolean>
  workbookRef: MutableRefObject<SheetWorkbookState | null>
}

function isSaveShortcut(event: ReactKeyboardEvent<HTMLDivElement>) {
  return hasCommandModifier(event) && event.key.toLowerCase() === 's'
}

const PASSIVE_WORKBOOK_NAVIGATION_KEYS = new Set(['ArrowDown', 'ArrowUp'])
const SHEET_EDGE_NAVIGATION_KEYS = ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'] as const
type SheetEdgeNavigationKey = typeof SHEET_EDGE_NAVIGATION_KEYS[number]
const EDITABLE_NAVIGATION_COMMIT_KEYS = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'Enter',
  'Return',
  'Tab',
])
const EDITABLE_NAVIGATION_DELTAS: Record<string, readonly [row: number, column: number]> = {
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  Enter: [1, 0],
  Return: [1, 0],
  Tab: [0, 1],
}
const REVERSE_EDITABLE_NAVIGATION_KEYS = new Set(['Enter', 'Return', 'Tab'])

function saveWorkbookNow({
  cancelScheduledSerialize,
  serializeCurrentWorkbook,
}: Pick<UseSheetKeyboardHandlersOptions, 'cancelScheduledSerialize' | 'serializeCurrentWorkbook'>) {
  cancelScheduledSerialize()
  serializeCurrentWorkbook()
}

function shouldCommitEditableFormulaInput(
  event: ReactKeyboardEvent<HTMLDivElement>,
  editableInput: HTMLInputElement | HTMLTextAreaElement | null,
) {
  return Boolean(editableInput) && (isPlainEnterKey(event) || event.key === 'Tab')
}

function shouldCommitEditableTextInput(
  event: ReactKeyboardEvent<HTMLDivElement>,
  editableInput: HTMLInputElement | HTMLTextAreaElement | null,
) {
  return Boolean(editableInput)
    && EDITABLE_NAVIGATION_COMMIT_KEYS.has(event.key)
    && !event.metaKey
    && !event.ctrlKey
    && !event.altKey
}

function dismissFormulaAutocomplete({
  setFormulaAutocomplete,
  setWikilinkAutocomplete,
}: Pick<UseSheetKeyboardHandlersOptions, 'setFormulaAutocomplete' | 'setWikilinkAutocomplete'>) {
  setFormulaAutocomplete(null)
  setWikilinkAutocomplete(null)
}

function focusWorkbookRootWhenSheetStillOwnsFocus(sheetElement: HTMLDivElement | null) {
  if (canSheetClaimFocus(sheetElement)) focusWorkbookRoot(sheetElement)
}

function restoreCommittedCellFocus(
  sheetElement: HTMLDivElement | null,
  sheetKeyboardCapturedRef: MutableRefObject<boolean>,
) {
  if (sheetKeyboardCapturedRef.current) focusWorkbookRootWhenSheetStillOwnsFocus(sheetElement)
}

function dispatchWindowNavigationKey(event: ReactKeyboardEvent<HTMLDivElement>) {
  window.dispatchEvent(new KeyboardEvent('keydown', {
    altKey: event.altKey,
    bubbles: true,
    cancelable: true,
    code: event.code,
    ctrlKey: event.ctrlKey,
    key: event.key,
    location: event.location,
    metaKey: event.metaKey,
    repeat: event.repeat,
    shiftKey: event.shiftKey,
  }))
}

function redirectPassiveWorkbookNavigation(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'releaseSheetKeyboard'
    | 'sheetKeyboardCapturedRef'
  >,
) {
  if (options.sheetKeyboardCapturedRef.current) return false
  if (!PASSIVE_WORKBOOK_NAVIGATION_KEYS.has(event.key)) return false
  if (!isSheetCellKeyboardTarget(sheetElement, event.target)) return false

  event.preventDefault()
  event.stopPropagation()
  event.nativeEvent.stopImmediatePropagation()
  options.releaseSheetKeyboard()
  dispatchWindowNavigationKey(event)
  return true
}

function commitEditableFormulaInput(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'commitExternalFormulaEditorInput'
    | 'sheetKeyboardCapturedRef'
    | 'setFormulaAutocomplete'
    | 'setWikilinkAutocomplete'
  >,
) {
  const editableInput = formulaInputFromTarget(event.target)
  if (!shouldCommitEditableFormulaInput(event, editableInput)) return false
  if (!options.commitExternalFormulaEditorInput(editableInput)) return false

  event.preventDefault()
  event.stopPropagation()
  dismissFormulaAutocomplete(options)
  window.setTimeout(() => restoreCommittedCellFocus(sheetElement, options.sheetKeyboardCapturedRef), 0)
  return true
}

function sheetEdgeNavigationKey(event: ReactKeyboardEvent<HTMLDivElement>): SheetEdgeNavigationKey | null {
  if (!hasCommandModifier(event)) return null
  return SHEET_EDGE_NAVIGATION_KEYS.includes(event.key as SheetEdgeNavigationKey)
    ? event.key as SheetEdgeNavigationKey
    : null
}

function edgeNavigationTarget(
  key: SheetEdgeNavigationKey,
  view: ReturnType<SheetWorkbookState['model']['getSelectedView']>,
) {
  switch (key) {
    case 'ArrowDown':
      return { column: view.column, leftColumn: view.left_column, row: MAX_SHEET_ROWS, topRow: MAX_SHEET_ROWS }
    case 'ArrowLeft':
      return { column: 1, leftColumn: 1, row: view.row, topRow: view.top_row }
    case 'ArrowRight':
      return { column: MAX_SHEET_COLUMNS, leftColumn: MAX_SHEET_COLUMNS, row: view.row, topRow: view.top_row }
    case 'ArrowUp':
      return { column: view.column, leftColumn: view.left_column, row: 1, topRow: 1 }
  }
}

function updateSheetEdgeSelection(
  current: SheetWorkbookState,
  key: SheetEdgeNavigationKey,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
  >,
) {
  const target = edgeNavigationTarget(key, current.model.getSelectedView())
  current.model.setSelectedCell(target.row, target.column)
  current.model.setTopLeftVisibleCell(target.topRow, target.leftColumn)
  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
}

function updateSheetDataEdgeSelection(
  current: SheetWorkbookState,
  { extend, key }: { extend: boolean; key: SheetEdgeNavigationKey },
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
  >,
) {
  const { model } = current
  const target = dataEdgeCell(model, extend ? selectionFocusCell(model) : model.getSelectedView(), key)
  if (extend) extendSelectionTo(model, target)
  else model.setSelectedCell(target.row, target.column)
  scrollSheetToCell(model, target, sheetElement?.querySelector('.sheet-container canvas') ?? null)
  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
}

function handleSheetEdgeNavigation(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'captureSheetKeyboard'
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
    | 'setFormulaAutocomplete'
    | 'setSheetContextMenu'
    | 'setWikilinkAutocomplete'
    | 'workbookRef'
  >,
) {
  const key = sheetEdgeNavigationKey(event)
  if (!key) return false
  if (!isSheetCellKeyboardTarget(sheetElement, event.target)) return false

  event.preventDefault()
  event.stopPropagation()
  event.nativeEvent.stopImmediatePropagation()
  options.captureSheetKeyboard()
  options.setFormulaAutocomplete(null)
  options.setSheetContextMenu(null)
  options.setWikilinkAutocomplete(null)

  const current = options.workbookRef.current
  if (!current) return true
  if (isMac()) updateSheetDataEdgeSelection(current, { extend: event.shiftKey, key }, sheetElement, options)
  else updateSheetEdgeSelection(current, key, options)
  return true
}

function isMacosRedoShortcut(event: ReactKeyboardEvent<HTMLDivElement>) {
  const hasRedoModifiers = event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey
  return isMac() && hasRedoModifiers && event.key.toLowerCase() === 'z'
}

/** IronCalc ignores Shift and undoes again, because its own redo key is Y. */
function redoSheetEdit(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
    | 'scheduleSerialize'
    | 'workbookRef'
  >,
) {
  if (!isMacosRedoShortcut(event) || !isSheetCellKeyboardTarget(sheetElement, event.target)) return false

  event.preventDefault()
  event.stopPropagation()
  options.workbookRef.current?.model.redo()
  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
  options.scheduleSerialize({ bodyRows: 'all' })
  return true
}

function commitEditableTextInput(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'commitSheetTextInput'
    | 'setFormulaAutocomplete'
    | 'setWikilinkAutocomplete'
    | 'workbookRef'
  >,
) {
  const editableInput = formulaInputFromTarget(event.target)
  if (!shouldCommitEditableTextInput(event, editableInput)) return false
  if (!options.commitSheetTextInput(editableInput)) return false

  dismissFormulaAutocomplete(options)
  blockOutOfBoundsEditableNavigation(event, options.workbookRef.current)
  return true
}

function blockOutOfBoundsEditableNavigation(
  event: ReactKeyboardEvent<HTMLDivElement>,
  current: SheetWorkbookState | null,
) {
  const target = editableNavigationTarget(event, current)
  if (!target || isValidSheetCoordinate(target)) return

  event.preventDefault()
  event.stopPropagation()
  event.nativeEvent.stopImmediatePropagation()
}

function editableNavigationTarget(
  event: ReactKeyboardEvent<HTMLDivElement>,
  current: SheetWorkbookState | null,
) {
  if (!current) return null
  const delta = EDITABLE_NAVIGATION_DELTAS[event.key]
  if (!delta) return null

  const direction = event.shiftKey && REVERSE_EDITABLE_NAVIGATION_KEYS.has(event.key) ? -1 : 1
  const view = current.model.getSelectedView()
  return {
    column: view.column + delta[1] * direction,
    row: view.row + delta[0] * direction,
  }
}

function isValidSheetCoordinate({ column, row }: { column: number; row: number }) {
  return [row >= 1, row <= MAX_SHEET_ROWS, column >= 1, column <= MAX_SHEET_COLUMNS].every(Boolean)
}

function shouldHandleCapturedEscape(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetKeyboardCapturedRef: MutableRefObject<boolean>,
) {
  return sheetKeyboardCapturedRef.current && event.key === 'Escape'
}

function scheduleCapturedKeyboardRelease(
  options: Pick<UseSheetKeyboardHandlersOptions, 'releaseSheetKeyboard'>,
) {
  window.setTimeout(options.releaseSheetKeyboard, 0)
}

function handleCapturedEscape(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'commitSheetTextInput'
    | 'releaseSheetKeyboard'
    | 'restoreSheetKeyboardFocus'
    | 'sheetKeyboardCapturedRef'
  >,
) {
  if (!shouldHandleCapturedEscape(event, options.sheetKeyboardCapturedRef)) return false
  if (isEditableWorkbookKeyboardTarget(sheetElement, event.target)) {
    options.commitSheetTextInput(formulaInputFromTarget(event.target))
    event.preventDefault()
    event.stopPropagation()
    event.nativeEvent.stopImmediatePropagation()
    options.restoreSheetKeyboardFocus()
    return true
  }
  scheduleCapturedKeyboardRelease(options)
  return true
}

function canClearSelectedCells(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
) {
  return isPlainCellClearKey(event) && isSheetCellKeyboardTarget(sheetElement, event.target)
}

function updateClearedSelection(
  current: SheetWorkbookState,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
    | 'scheduleSerialize'
  >,
) {
  const dirtyRows = dirtyRowsForSelectedRange(current.model)
  clearSelectedRangeContents(current.model)
  options.refreshWorkbook()
  options.scheduleSelectionChromePatch()
  options.scheduleSerialize({ bodyRows: dirtyRows })
}

function clearSelectedCells(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'captureSheetKeyboard'
    | 'refreshWorkbook'
    | 'scheduleSelectionChromePatch'
    | 'scheduleSerialize'
    | 'setFormulaAutocomplete'
    | 'setSheetContextMenu'
    | 'workbookRef'
  >,
) {
  if (!canClearSelectedCells(event, sheetElement)) return false
  const current = options.workbookRef.current
  if (!current) return true

  options.captureSheetKeyboard()
  event.preventDefault()
  event.stopPropagation()
  updateClearedSelection(current, options)
  options.setFormulaAutocomplete(null)
  options.setSheetContextMenu(null)
  return true
}

function canStartSelectedCellEdit(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
) {
  return isPlainEnterKey(event) && isSheetCellKeyboardTarget(sheetElement, event.target)
}

function startSelectedCellEdit(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'captureSheetKeyboard'
    | 'scheduleSelectionChromePatch'
  >,
) {
  if (!canStartSelectedCellEdit(event, sheetElement)) return false

  options.captureSheetKeyboard()
  event.preventDefault()
  event.stopPropagation()
  startCellEdit(sheetElement)
  options.scheduleSelectionChromePatch()
  return true
}

function stopEscapeKeyPropagation(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: Pick<UseSheetKeyboardHandlersOptions, 'releaseSheetKeyboard'>,
) {
  if (event.key !== 'Escape') return false
  event.stopPropagation()
  if (!isEditableTarget(event.target)) options.releaseSheetKeyboard()
  return true
}

function stopSpreadsheetKeyPropagation(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (isEditableTarget(event.target)) return
  if (isSpreadsheetKey(event)) event.stopPropagation()
}

function stopWorkbookKeyPropagation(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: Pick<UseSheetKeyboardHandlersOptions,
    | 'releaseSheetKeyboard'
    | 'restoreSheetKeyboardFocus'
  >,
) {
  if (stopEscapeKeyPropagation(event, options)) return
  stopSpreadsheetKeyPropagation(event)
}

/** IronCalc treats Control like ⌘, so Control shortcuts must not reach it on macOS. */
function ignoreMacosControlKey(event: ReactKeyboardEvent<HTMLDivElement>, sheetElement: HTMLDivElement | null) {
  const isControlShortcut = isMac() && event.ctrlKey && !event.metaKey && event.key !== 'Control'
  if (!isControlShortcut || !isSheetCellKeyboardTarget(sheetElement, event.target)) return false
  event.stopPropagation()
  return true
}

function handleWorkbookCommandKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: UseSheetKeyboardHandlersOptions,
): boolean {
  if (ignoreMacosControlKey(event, sheetElement)) return true
  if (isSaveShortcut(event)) saveWorkbookNow(options)
  if (redoSheetEdit(event, sheetElement, options)) return true
  if (handleSheetEdgeNavigation(event, sheetElement, options)) return true
  if (handleSheetSelectAll(event, sheetElement, options)) return true
  if (redirectPassiveWorkbookNavigation(event, sheetElement, options)) return true
  if (commitEditableFormulaInput(event, sheetElement, options)) return true
  return false
}

function handleAutocompleteKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: UseSheetKeyboardHandlersOptions,
): boolean {
  options.handleWikilinkKeyDown(event)
  if (event.defaultPrevented) return true

  options.handleFormulaKeyDown(event)
  return event.defaultPrevented
}

function handleWorkbookActionKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  sheetElement: HTMLDivElement | null,
  options: UseSheetKeyboardHandlersOptions,
): void {
  if (handleCapturedEscape(event, sheetElement, options)) return
  if (clearSelectedCells(event, sheetElement, options)) return
  startSelectedCellEdit(event, sheetElement, options)
}

function processKeyDownCapture(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: UseSheetKeyboardHandlersOptions,
) {
  const sheetElement = options.sheetElementRef.current

  if (handleWorkbookCommandKeyDown(event, sheetElement, options)) return
  if (handleAutocompleteKeyDown(event, options)) return
  if (commitEditableTextInput(event, options)) return
  handleWorkbookActionKeyDown(event, sheetElement, options)
}

function processSheetKeyDown(
  event: ReactKeyboardEvent<HTMLDivElement>,
  options: UseSheetKeyboardHandlersOptions,
) {
  if (!options.sheetKeyboardCapturedRef.current) return
  stopWorkbookKeyPropagation(event, options)
}

export function useSheetKeyboardHandlers(options: UseSheetKeyboardHandlersOptions) {
  const handleKeyDownCapture = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    processKeyDownCapture(event, options)
  }, [options])

  const handleSheetKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    processSheetKeyDown(event, options)
  }, [options])

  return { handleKeyDownCapture, handleSheetKeyDown }
}
