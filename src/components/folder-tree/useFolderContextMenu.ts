import { useCallback, type MouseEvent as ReactMouseEvent } from 'react'
import type { FolderNode } from '../../types'
import type { FolderFileActions } from '../../hooks/useFileActions'
import { requestCreateNoteInFolder } from '../../hooks/noteCreationRequests'
import { useCanChangeVault } from '../../hooks/useVaultAccess'
import { optionalHandler } from '../../utils/optionalHandler'
import { useContextMenu } from '../useContextMenu'

interface UseFolderContextMenuInput {
  onDeleteFolder?: (folderPath: string, rootPath?: string) => void
  folderFileActions?: FolderFileActions
  onCreateFolder?: (folderPath: string, rootPath?: string) => void
  onStartRenameFolder?: (folderPath: string, rootPath?: string) => void
  canRenameDeleteFolder?: (folderPath: string, rootPath?: string) => boolean
}

/** Stays closed without any action: an empty menu would only take the browser's own away. */
function useFolderMenu(hasActions: boolean) {
  const { openContextMenuFromPointer, ...menu } = useContextMenu<{ path: string; rootPath?: string }>()
  const handleOpenMenu = useCallback((node: FolderNode, event: ReactMouseEvent<HTMLElement>) => {
    if (hasActions) openContextMenuFromPointer({ path: node.path, rootPath: node.rootPath }, event)
  }, [hasActions, openContextMenuFromPointer])
  return { ...menu, handleOpenMenu }
}

export function useFolderContextMenu({
  onDeleteFolder,
  folderFileActions,
  onCreateFolder,
  onStartRenameFolder,
  canRenameDeleteFolder,
}: UseFolderContextMenuInput) {
  const canCreateNotes = useCanChangeVault()
  const hasActions = [canCreateNotes, onCreateFolder, folderFileActions, onStartRenameFolder, onDeleteFolder].some(Boolean)
  const { closeContextMenu, contextMenu, contextMenuRef, handleOpenMenu } = useFolderMenu(hasActions)

  const handleCreateNoteFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    requestCreateNoteInFolder(folderPath, rootPath)
  }, [closeContextMenu])

  const handleCreateFolderFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    onCreateFolder?.(folderPath, rootPath)
  }, [closeContextMenu, onCreateFolder])

  const handleRenameFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    onStartRenameFolder?.(folderPath, rootPath)
  }, [closeContextMenu, onStartRenameFolder])

  const handleDeleteFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    onDeleteFolder?.(folderPath, rootPath)
  }, [closeContextMenu, onDeleteFolder])

  const handleRevealFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    folderFileActions?.revealFolder(folderPath, rootPath)
  }, [closeContextMenu, folderFileActions])

  const handleCopyPathFromMenu = useCallback((folderPath: string, rootPath?: string) => {
    closeContextMenu()
    folderFileActions?.copyFolderPath(folderPath, rootPath)
  }, [closeContextMenu, folderFileActions])
  const menu = contextMenu ? {
    path: contextMenu.target.path,
    rootPath: contextMenu.target.rootPath,
    x: contextMenu.pos.x,
    y: contextMenu.pos.y,
    canRenameDelete: canRenameDeleteFolder?.(contextMenu.target.path, contextMenu.target.rootPath) ?? true,
  } : null

  return {
    closeContextMenu,
    contextMenu: menu,
    handleCopyPathFromMenu: optionalHandler(folderFileActions, handleCopyPathFromMenu),
    handleCreateFolderFromMenu: optionalHandler(onCreateFolder, handleCreateFolderFromMenu),
    handleCreateNoteFromMenu: optionalHandler(canCreateNotes, handleCreateNoteFromMenu),
    handleDeleteFromMenu: optionalHandler(onDeleteFolder, handleDeleteFromMenu),
    handleOpenMenu,
    handleRevealFromMenu: optionalHandler(folderFileActions, handleRevealFromMenu),
    handleRenameFromMenu: optionalHandler(onStartRenameFolder, handleRenameFromMenu),
    menuRef: contextMenuRef,
  }
}
