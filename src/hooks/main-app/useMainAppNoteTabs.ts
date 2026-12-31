import { useCallback, useEffect } from 'react'
import type { VaultEntry } from '../../types'
import { isActiveElementInsideEditorSurface } from '../../utils/appOrchestration'
import { shouldReplaceSyncedTabEntry } from '../../utils/tabEntrySync'
import { useActiveNoteLocation } from '../useActiveNoteLocation'
import { useAiWorkspaceWindowBridgeEvents } from '../useAiWorkspaceWindowBridgeEvents'
import { useAppNavigation } from '../useAppNavigation'
import type { useAutoSync } from '../useAutoSync'
import { useLinkedNoteLookup } from '../useLinkedNoteLookup'
import { useMovedNote } from '../useMovedNote'
import type { useNoteActions } from '../useNoteActions'
import { syncVaultAssetScope, useNoteWindowLifecycle } from '../useNoteWindowLifecycle'
import { useTakenBackNote } from '../useTakenBackNote'
import { useVaultBridge } from '../useVaultBridge'
import { useVaultRefreshHandlers } from '../useVaultRefreshHandlers'
import { useVaultWatcher } from '../useVaultWatcher'
import type { MainAppEditorFlush } from './useMainAppNoteCore'

type NoteActions = ReturnType<typeof useNoteActions>
type MainAppNoteTabs = ReturnType<typeof useMainAppNoteTabs>
type MainAppVaultRefresh = ReturnType<typeof useMainAppVaultRefresh>

export function useMainAppNoteTabs(ctx: MainAppEditorFlush, notes: NoteActions) {
  const { pinnedSavedView, noteWindowParams, handleSetSelection, resolvedPath } = ctx
  const createNoteInPinnedView = (
    type?: string,
    options?: Parameters<typeof notes.handleCreateNoteImmediate>[1],
  ) => {
    notes.handleCreateNoteImmediate(type ?? pinnedSavedView.creationType ?? undefined, {
      ...options,
      properties: { ...pinnedSavedView.creationProperties, ...options?.properties },
    })
  }
  const lookUpNote = useLinkedNoteLookup({
    locale: ctx.appLocale,
    reloadVault: ctx.vault.reloadVault,
    setToastMessage: ctx.setToastMessage,
    vaultPath: resolvedPath,
  })
  const { ready } = useActiveNoteLocation({
    activeNotePath: notes.activeTabPath,
    enabled: !noteWindowParams,
    entries: ctx.visibleEntries,
    isVaultLoading: ctx.noteLocationLoading,
    lookUpNote,
    openNote: notes.handleSelectNote,
    selection: ctx.selection,
    setSelection: handleSetSelection,
    vaultPath: resolvedPath,
    vaults: ctx.vaultSwitcher.allVaults,
    views: ctx.vault.views,
  })
  useNoteWindowLifecycle({
    activeTabPath: notes.activeTabPath,
    handleSelectNote: notes.handleSelectNote,
    noteWindowParams,
    openTabWithContent: notes.openTabWithContent,
    setToastMessage: ctx.setToastMessage,
    tabs: notes.tabs,
  })
  useTakenBackNote(notes.activeTabPath, notes.closeAllTabs)
  useMovedNote(notes, ctx.visibleEntries)
  /** Until the note to start with is known, the editor says neither that it is gone nor that none is selected. */
  const openingNote = !ready && notes.activeTabPath === null
  return { ...ctx, notes, createNoteInPinnedView, openingNote }
}

function useVaultAssetScopeSync(watchedVaultPaths: string[]) {
  useEffect(() => {
    if (watchedVaultPaths.length === 0) return
    let cancelled = false
    for (const vaultPath of watchedVaultPaths) {
      void syncVaultAssetScope(vaultPath).catch((err) => {
        if (!cancelled) console.warn('[vault] Failed to sync asset scope:', err)
      })
    }
    return () => {
      cancelled = true
    }
  }, [watchedVaultPaths])
}

export function useMainAppVaultRefresh(ctx: MainAppNoteTabs) {
  const { notes, setGitHistoryRefreshKey, resolvedPath, watchedVaultPaths } = ctx
  const { handleFocusedVaultUpdate, handlePulledVaultUpdate, refocusActiveEditor } = useVaultRefreshHandlers({
    closeAllTabs: notes.closeAllTabs,
    handleReplaceActiveTab: notes.handleReplaceActiveTab,
    noteActiveTabPath: notes.activeTabPath,
    noteActiveTabPathRef: notes.activeTabPathRef,
    noteWindowParams: ctx.noteWindowParams,
    refreshGitModifiedFiles: ctx.refreshGitModifiedFiles,
    resolvedPath,
    tabs: notes.tabs,
    vault: ctx.vault,
    visibleEntries: ctx.visibleEntries,
  })
  const refreshGitHistorySurfaces = useCallback(() => {
    setGitHistoryRefreshKey((key) => key + 1)
  }, [setGitHistoryRefreshKey])
  useVaultAssetScopeSync(watchedVaultPaths)
  useVaultWatcher({
    vaultPath: resolvedPath,
    vaultPaths: watchedVaultPaths,
    onVaultChanged: handleFocusedVaultUpdate,
    filterChangedPaths: ctx.filterExternalVaultPaths,
  })
  return { ...ctx, handlePulledVaultUpdate, refocusActiveEditor, refreshGitHistorySurfaces }
}

// Keep note entry in sync with vault entries so banners (trash/archive)
// and read-only state react immediately without reopening the note.
function useSyncedTabEntries(visibleEntries: VaultEntry[], setNoteTabs: NoteActions['setTabs']) {
  useEffect(() => {
    setNoteTabs(prev => {
      let changed = false
      const next = prev.map(tab => {
        const fresh = visibleEntries.find(e => e.path === tab.entry.path)
        if (fresh && shouldReplaceSyncedTabEntry(tab.entry, fresh)) {
          changed = true
          return { ...tab, entry: fresh }
        }
        return tab
      })
      return changed ? next : prev
    })
  }, [visibleEntries, setNoteTabs])
}

function useMainAppVaultBridge(ctx: MainAppVaultRefresh, entriesByPath: ReturnType<typeof useAppNavigation>['entriesByPath']) {
  const { notes, vault } = ctx
  const vaultBridge = useVaultBridge({
    entriesByPath,
    resolvedPath: ctx.resolvedPath,
    reloadVault: vault.reloadVault,
    reloadFolders: vault.reloadFolders,
    reloadViews: vault.reloadViews,
    closeAllTabs: notes.closeAllTabs,
    replaceActiveTab: notes.handleReplaceActiveTab,
    refocusActiveEditor: ctx.refocusActiveEditor,
    hasUnsavedChanges: (path) => vault.unsavedPaths.has(path),
    shouldRefocusActiveEditor: isActiveElementInsideEditorSurface,
    onSelectNote: notes.handleSelectNote,
    activeTabPath: notes.activeTabPath,
    getActiveTabPath: () => notes.activeTabPathRef.current,
  })
  useAiWorkspaceWindowBridgeEvents({
    onFileCreated: vaultBridge.handleAgentFileCreated,
    onFileModified: vaultBridge.handleAgentFileModified,
    onOpenNote: notes.handleNavigateWikilink,
    onVaultChanged: vaultBridge.handleAgentVaultChanged,
  })
  return vaultBridge
}

export function useMainAppNoteNavigation(ctx: MainAppVaultRefresh, autoSync: ReturnType<typeof useAutoSync>) {
  const { notes, visibleEntries, handleEnterNeighborhood } = ctx
  const { handleReplaceActiveTab } = notes
  useSyncedTabEntries(visibleEntries, notes.setTabs)

  const { handleGoBack, handleGoForward, canGoBack, canGoForward, entriesByPath } = useAppNavigation({
    entries: visibleEntries,
    activeTabPath: notes.activeTabPath,
    onSelectNote: notes.handleSelectNote,
  })

  const handleOpenFavorite = useCallback(async (entry: VaultEntry) => {
    await handleReplaceActiveTab(entry)
    handleEnterNeighborhood(entry)
  }, [handleEnterNeighborhood, handleReplaceActiveTab])

  const vaultBridge = useMainAppVaultBridge(ctx, entriesByPath)
  return {
    ...ctx, autoSync, handleGoBack, handleGoForward, canGoBack, canGoForward, entriesByPath,
    handleOpenFavorite, vaultBridge,
  }
}
