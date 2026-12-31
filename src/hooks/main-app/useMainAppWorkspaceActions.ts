import { useCallback } from 'react'
import type { VaultEntry, WorkspaceIdentity } from '../../types'
import { createVaultFolder } from '../../utils/vaultFolderCreation'
import { vaultPathForEntry } from '../../utils/workspaces'
import { useAiActivity } from '../useAiActivity'
import {
  useAppListPropertyCommands,
  useAppNotePropertyCommands,
  useAppNoteWindowCommands,
} from '../useAppNoteCommands'
import { useFolderDeletionHint } from '../useDeletedNotes'
import { useFolderActions } from '../useFolderActions'
import type { MainAppNoteCore } from './useMainAppNoteCore'

export type MainAppWorkspaceActions = ReturnType<typeof useMainAppWorkspaceActions>

function useChangeNoteWorkspace(ctx: MainAppNoteCore) {
  const {
    appSave, effectiveSelection, flushEditorStateBeforeAction, handleSetSelection, markRecentVaultWrite,
    notes, refreshGitModifiedFiles, resolvedPath, vault, setToastMessage,
  } = ctx
  return useCallback(async (entry: VaultEntry, workspace: WorkspaceIdentity) => {
    const sourceVaultPath = vaultPathForEntry(entry, resolvedPath)
    if (sourceVaultPath === workspace.path) return

    try {
      await flushEditorStateBeforeAction(entry.path)
      const result = await notes.handleMoveNoteToWorkspace(
        entry.path,
        workspace,
        sourceVaultPath,
        (oldPath, newEntry) => {
          appSave.trackRenamedPath(oldPath, newEntry.path)
          vault.replaceEntry(oldPath, newEntry)
          if (effectiveSelection.kind === 'entity' && effectiveSelection.entry.path === oldPath) {
            handleSetSelection({
              kind: 'entity',
              entry: {
                ...effectiveSelection.entry,
                ...newEntry,
              },
            })
          }
        },
      )
      if (!result) return

      markRecentVaultWrite(entry.path)
      markRecentVaultWrite(result.new_path)
      await refreshGitModifiedFiles()
    } catch (err) {
      console.error('Failed to change note workspace:', err)
      setToastMessage(`Failed to move note: ${String(err)}`)
    }
  }, [
    appSave,
    effectiveSelection,
    flushEditorStateBeforeAction,
    handleSetSelection,
    markRecentVaultWrite,
    notes,
    refreshGitModifiedFiles,
    resolvedPath,
    setToastMessage,
    vault
  ])
}

function useCreateFolder(resolvedPath: string, vault: MainAppNoteCore['vault'], setToastMessage: (message: string) => void) {
  return useCallback(async (
    name: string,
    parent?: { path: string; rootPath?: string },
  ) => {
    try {
      await createVaultFolder({ name, parent, defaultVaultPath: resolvedPath })
      await vault.reloadFolders()
      setToastMessage(`Created folder "${name}"`)
      return true
    } catch (e) {
      setToastMessage(`Failed to create folder: ${e}`)
      return false
    }
  }, [resolvedPath, setToastMessage, vault])
}

export function useMainAppWorkspaceActions(ctx: MainAppNoteCore) {
  const { vaultBridge, handleSetSelection, handlePulledVaultUpdate, resolvedPath, notes, vault, setToastMessage } = ctx
  const handleChangeWorkspace = useChangeNoteWorkspace(ctx)

  const aiActivity = useAiActivity({
    onOpenNote: vaultBridge.openNoteByPath,
    onOpenTab: vaultBridge.openNoteByPath,
    onSetFilter: (filterType) => {
      handleSetSelection({ kind: 'sectionGroup', type: filterType })
    },
    onVaultChanged: (path) => { void handlePulledVaultUpdate(path ? [path] : [], resolvedPath) },
  }, ctx.platformCapabilities.mcp)

  const noteProperties = useAppNotePropertyCommands(notes, ctx.setInspectorCollapsed)
  const listProperties = useAppListPropertyCommands({
    effectiveSelection: ctx.effectiveSelection,
    updateConfig: ctx.updateConfig,
    vaultConfig: ctx.vaultConfig,
  })
  const handleCreateFolder = useCreateFolder(resolvedPath, vault, setToastMessage)

  const folderActions = useFolderActions({
    vaultPath: resolvedPath,
    selection: ctx.effectiveSelection,
    setSelection: handleSetSelection,
    setTabs: notes.setTabs,
    activeTabPathRef: notes.activeTabPathRef,
    handleSwitchTab: notes.handleSwitchTab,
    closeAllTabs: notes.closeAllTabs,
    reloadVault: vault.reloadVault,
    reloadFolders: vault.reloadFolders,
    setToastMessage,
    deletionHint: useFolderDeletionHint(ctx.appLocale),
  })
  const noteWindowCommands = useAppNoteWindowCommands(notes, resolvedPath)
  return {
    ...ctx, ...noteProperties, ...listProperties,
    ...(ctx.platformCapabilities.multiWindow && noteWindowCommands),
    handleChangeWorkspace, aiActivity, handleCreateFolder, folderActions,
  }
}
