import {
  useCallback,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
  type SetStateAction,
} from 'react'
import type { ViewFile } from '../../types'
import { isMac } from '../../utils/platform'
import { getElementMenuPosition } from './sidebarHooks'
import { useContextMenu, useOutsideClick } from '../useContextMenu'
import type { MenuPosition, ViewDefinitionPatchHandler } from './SidebarViewActions'

interface SidebarViewItemInteractionInput {
  view: ViewFile
  onSelect: () => void
  onEditView?: (filename: string, rootPath?: string) => void
  onDeleteView?: (filename: string, rootPath?: string) => void
  onUpdateViewDefinition?: ViewDefinitionPatchHandler
  onPinView?: (filename: string) => void
}

type ViewFilenameAction = (filename: string, rootPath?: string) => void

type RowKeyboardAction = 'select' | 'rename' | 'menu'

const ROW_KEYBOARD_ACTIONS: Partial<Record<string, RowKeyboardAction>> = {
  Enter: 'select',
  ' ': 'select',
  F2: 'rename',
  ContextMenu: 'menu',
}

/** As in Finder: Return renames and Control+Return opens the menu. Space still selects. */
function getMacosReturnAction(event: KeyboardEvent<HTMLElement>, canRename: boolean): RowKeyboardAction | null {
  if (!isMac() || event.key !== 'Enter') return null
  if (event.ctrlKey) return 'menu'
  return canRename ? 'rename' : 'select'
}

function getRowKeyboardAction(event: KeyboardEvent<HTMLElement>, canRename: boolean): RowKeyboardAction | null {
  const macosReturnAction = getMacosReturnAction(event, canRename)
  if (macosReturnAction) return macosReturnAction
  const directAction = ROW_KEYBOARD_ACTIONS[event.key]
  if (directAction) return directAction
  return event.shiftKey && event.key === 'F10' ? 'menu' : null
}

function runViewFilenameAction(view: ViewFile, action?: ViewFilenameAction) {
  if (!action) return
  if (view.rootPath) action(view.filename, view.rootPath)
  else action(view.filename)
}

function commitViewRename(view: ViewFile, nextName: string, onUpdateViewDefinition?: ViewDefinitionPatchHandler) {
  const trimmed = nextName.trim()
  if (trimmed && trimmed !== view.definition.name) {
    if (view.rootPath) onUpdateViewDefinition?.(view.filename, { name: trimmed }, view.rootPath)
    else onUpdateViewDefinition?.(view.filename, { name: trimmed })
  }
}

function useViewInteractionState() {
  const [customizePos, setCustomizePos] = useState<MenuPosition | null>(null)
  const [isRenaming, setIsRenaming] = useState(false)
  const customizeRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLElement>(null)
  const { closeContextMenu, contextMenu, contextMenuRef, openContextMenuAt, openContextMenuFromPointer } =
    useContextMenu<string>()
  const closeCustomize = useCallback(() => setCustomizePos(null), [])

  useOutsideClick(customizeRef, !!customizePos, closeCustomize)

  return {
    closeContextMenu,
    closeCustomize,
    contextMenuPos: contextMenu?.pos ?? null,
    contextMenuRef,
    customizePos,
    customizeRef,
    isRenaming,
    rowRef,
    setCustomizePos,
    setIsRenaming,
    openContextMenuAt,
    openContextMenuFromPointer,
  }
}

function useViewRenameActions({
  closeContextMenu,
  closeCustomize,
  onUpdateViewDefinition,
  setIsRenaming,
  view,
}: {
  closeContextMenu: () => void
  closeCustomize: () => void
  onUpdateViewDefinition?: ViewDefinitionPatchHandler
  setIsRenaming: Dispatch<SetStateAction<boolean>>
  view: ViewFile
}) {
  const startRename = useCallback(() => {
    if (!onUpdateViewDefinition) return
    closeContextMenu()
    closeCustomize()
    setIsRenaming(true)
  }, [closeContextMenu, closeCustomize, onUpdateViewDefinition, setIsRenaming])

  const handleRenameSubmit = useCallback(
    (nextName: string) => {
    setIsRenaming(false)
    commitViewRename(view, nextName, onUpdateViewDefinition)
    },
    [onUpdateViewDefinition, setIsRenaming, view],
  )

  return { handleRenameSubmit, startRename }
}

function useViewMenuActions(
  options: SidebarViewItemInteractionInput & {
    closeContextMenu: () => void
    contextMenuPos: MenuPosition | null
    openContextMenuAt: (target: string, pos: MenuPosition) => void
    openContextMenuFromPointer: (target: string, event: MouseEvent) => void
    rowRef: RefObject<HTMLElement | null>
    setCustomizePos: Dispatch<SetStateAction<MenuPosition | null>>
  },
) {
  const {
    view,
    onEditView,
    onDeleteView,
    onUpdateViewDefinition,
    onPinView,
    closeContextMenu,
    contextMenuPos,
    openContextMenuAt,
    openContextMenuFromPointer,
    rowRef,
    setCustomizePos,
  } = options
  const hasMenuActions = !!(onEditView || onDeleteView || onUpdateViewDefinition || onPinView)

  const handleContextMenu = useCallback(
    (event: MouseEvent) => {
    if (!hasMenuActions) return
    setCustomizePos(null)
    openContextMenuFromPointer(view.filename, event)
    },
    [hasMenuActions, openContextMenuFromPointer, setCustomizePos, view.filename],
  )

  const openKeyboardContextMenu = useCallback(() => {
    setCustomizePos(null)
    openContextMenuAt(view.filename, getElementMenuPosition(rowRef.current))
  }, [openContextMenuAt, rowRef, setCustomizePos, view.filename])

  const handleEdit = useCallback(() => {
    closeContextMenu()
    runViewFilenameAction(view, onEditView)
  }, [closeContextMenu, onEditView, view])

  const handleDelete = useCallback(() => {
    closeContextMenu()
    runViewFilenameAction(view, onDeleteView)
  }, [closeContextMenu, onDeleteView, view])

  const handleCustomize = useCallback(() => {
    setCustomizePos(contextMenuPos ?? { x: 20, y: 100 })
    closeContextMenu()
  }, [closeContextMenu, contextMenuPos, setCustomizePos])

  return {
    handleContextMenu,
    handleCustomize,
    handleDelete,
    handleEdit,
    openKeyboardContextMenu,
  }
}

function useViewRowKeyboardActions({
  canRename,
  isRenaming,
  onSelect,
  openKeyboardContextMenu,
  startRename,
}: {
  canRename: boolean
  isRenaming: boolean
  onSelect: () => void
  openKeyboardContextMenu: () => void
  startRename: () => void
}) {
  const runKeyboardAction = useCallback(
    (action: RowKeyboardAction) => {
    switch (action) {
      case 'select':
        onSelect()
        return
      case 'rename':
        startRename()
        return
      case 'menu':
        openKeyboardContextMenu()
    }
    },
    [onSelect, openKeyboardContextMenu, startRename],
  )

  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
    if (isRenaming) return
    const action = getRowKeyboardAction(event, canRename)
    if (!action) return
    event.preventDefault()
    runKeyboardAction(action)
    },
    [canRename, isRenaming, runKeyboardAction],
  )
}

export function useSidebarViewItemInteractions(input: SidebarViewItemInteractionInput) {
  const { onSelect, onUpdateViewDefinition, view } = input
  const state = useViewInteractionState()
  const rename = useViewRenameActions({
    closeContextMenu: state.closeContextMenu,
    closeCustomize: state.closeCustomize,
    onUpdateViewDefinition,
    setIsRenaming: state.setIsRenaming,
    view,
  })
  const menu = useViewMenuActions({
    ...input,
    closeContextMenu: state.closeContextMenu,
    contextMenuPos: state.contextMenuPos,
    openContextMenuAt: state.openContextMenuAt,
    openContextMenuFromPointer: state.openContextMenuFromPointer,
    rowRef: state.rowRef,
    setCustomizePos: state.setCustomizePos,
  })
  const handleRowKeyDown = useViewRowKeyboardActions({
    canRename: !!onUpdateViewDefinition,
    isRenaming: state.isRenaming,
    onSelect,
    openKeyboardContextMenu: menu.openKeyboardContextMenu,
    startRename: rename.startRename,
  })

  return {
    closeCustomize: state.closeCustomize,
    contextMenuPos: state.contextMenuPos,
    contextMenuRef: state.contextMenuRef,
    customizePos: state.customizePos,
    customizeRef: state.customizeRef,
    handleContextMenu: menu.handleContextMenu,
    handleCustomize: menu.handleCustomize,
    handleDelete: menu.handleDelete,
    handleEdit: menu.handleEdit,
    handleRenameSubmit: rename.handleRenameSubmit,
    handleRowKeyDown,
    isRenaming: state.isRenaming,
    rowRef: state.rowRef,
    setIsRenaming: state.setIsRenaming,
    startRename: rename.startRename,
  }
}
