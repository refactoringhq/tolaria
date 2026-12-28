import { useCallback } from 'react'
import { translate } from '../../lib/i18n'
import { trackEvent } from '../../lib/telemetry'
import { resolveTypeDeleteRequest, typeDeleteBlockedMessageKey } from '../../utils/typeDeletion'
import { vaultPathForEntry } from '../../utils/workspaces'
import { useAppViewActions } from '../useAppViewActions'
import { useBulkActions } from '../useBulkActions'
import { useDeleteActions } from '../useDeleteActions'
import { useEntryActions } from '../useEntryActions'
import { useGitHistory } from '../useGitHistory'
import { useNoteTrash } from '../useNoteTrash'
import type { MainAppTrackedEditing } from './useMainAppTrackedEditing'

export type MainAppEntryActions = ReturnType<typeof useMainAppEntryActions>

function useMainAppDeleteActions(ctx: MainAppTrackedEditing) {
  const { notes, vault, resolvedPath } = ctx
  const resolveVaultPathForNotePath = useCallback((path: string) => {
    const entry = vault.entries.find((candidate) => candidate.path === path)
    return entry ? vaultPathForEntry(entry, resolvedPath) : resolvedPath
  }, [resolvedPath, vault.entries])
  const trash = useNoteTrash({
    entries: vault.entries,
    openPath: notes.activeTabPath,
    locale: ctx.appLocale,
    flushNote: ctx.flushEditorStateBeforeMutation,
    putBackEntries: vault.putBackEntries,
    openNote: notes.openTabWithContent,
    reloadVault: vault.reloadVault,
    reloadFolders: vault.reloadFolders,
    onToast: ctx.setToastMessage,
  })

  return useDeleteActions({
    onDeselectNote: (path: string) => { if (notes.activeTabPath === path) notes.closeAllTabs() },
    removeEntry: vault.removeEntry,
    removeEntries: vault.removeEntries,
    resolveVaultPathForPath: resolveVaultPathForNotePath,
    refreshModifiedFiles: ctx.refreshGitModifiedFiles,
    reloadVault: vault.reloadVault,
    setToastMessage: ctx.setToastMessage,
    trash,
  })
}

function useDeleteType(ctx: MainAppTrackedEditing, deleteActions: ReturnType<typeof useDeleteActions>) {
  const { appLocale, vault, setToastMessage } = ctx
  return useCallback((typeName: string) => {
    const request = resolveTypeDeleteRequest(vault.entries, typeName)
    if (request.kind === 'blocked') {
      trackEvent('sidebar_type_delete_blocked', {
        reason: request.reason,
        instance_count: request.instanceCount,
      })
      setToastMessage(translate(appLocale, typeDeleteBlockedMessageKey(request), {
        count: request.instanceCount,
        type: typeName,
      }))
      return
    }

    trackEvent('sidebar_type_delete_requested')
    deleteActions.handleDeleteNote(request.typeEntry.path)
  }, [appLocale, deleteActions, setToastMessage, vault.entries])
}

function viewActionOptions(ctx: MainAppTrackedEditing): Parameters<typeof useAppViewActions>[0] {
  return {
    editingView: ctx.dialogs.editingView,
    graphDefaultWorkspacePath: ctx.graphDefaultWorkspacePath,
    handleSetSelection: ctx.handleSetSelection,
    multiWorkspaceEnabled: ctx.multiWorkspaceEnabled,
    notes: ctx.notes,
    onOpenEditView: ctx.dialogs.openEditView,
    resolvedPath: ctx.resolvedPath,
    selection: ctx.selection,
    setToastMessage: ctx.setToastMessage,
    vault: ctx.vault,
    visibleEntries: ctx.visibleEntries,
  }
}

export function useMainAppEntryActions(ctx: MainAppTrackedEditing) {
  const { notes, vault, layout, effectiveShowAIChat, visibleEntries, setToastMessage } = ctx
  const entryActions = useEntryActions({
    entries: visibleEntries, locale: ctx.appLocale, updateEntry: vault.updateEntry,
    handleUpdateFrontmatter: notes.handleUpdateFrontmatter,
    handleDeleteProperty: notes.handleDeleteProperty, setToastMessage,
    createTypeEntry: notes.createTypeEntrySilent,
    onBeforeAction: ctx.flushEditorStateBeforeAction,
    actionHistory: notes.actionHistory,
  })
  const deleteActions = useMainAppDeleteActions(ctx)
  const handleDeleteType = useDeleteType(ctx, deleteActions)

  const shouldLoadGitHistory = !layout.inspectorCollapsed && !effectiveShowAIChat
  const gitHistory = useGitHistory(notes.activeTabPath, ctx.loadGitHistoryForPath, shouldLoadGitHistory, ctx.gitHistoryRefreshKey)
  const {
    availableFields, handleCreateMissingType, handleCreateOrUpdateView, handleCreateType, handleDeleteView,
    handleEditView, handleSidebarUpdateViewDefinition, handleUpdateViewDefinition,
  } = useAppViewActions(viewActionOptions(ctx))
  const bulkActions = useBulkActions(entryActions, visibleEntries, setToastMessage)
  return {
    ...ctx, availableFields, handleCreateMissingType, handleCreateOrUpdateView, handleCreateType, handleDeleteView,
    handleEditView, handleSidebarUpdateViewDefinition, handleUpdateViewDefinition,
    entryActions, deleteActions, handleDeleteType, gitHistory, bulkActions,
  }
}
