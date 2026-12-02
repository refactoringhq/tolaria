import { useCallback, useEffect } from 'react'
import { isTauri, mockInvoke } from '../../mock-tauri'
import { vaultPathForEntry } from '../../utils/workspaces'
import type { MainAppCommitFlow } from './useMainAppCommitFlow'

export type MainAppTrackedEditing = ReturnType<typeof useMainAppTrackedEditing>

function useTrackedSave(ctx: MainAppCommitFlow) {
  const {
    appSave, isChangesSelection, loadModifiedFilesForRepository, notes, recordAutoGitActivity, resolvedPath,
    flushPendingEditorContentRef, flushPendingRawContentRef,
  } = ctx
  const handleAppSave = appSave.handleSave
  return useCallback(async (...args: Parameters<typeof handleAppSave>) => {
    if (notes.activeTabPath) {
      flushPendingEditorContentRef.current?.(notes.activeTabPath)
      flushPendingRawContentRef.current?.(notes.activeTabPath)
    }
    const result = await handleAppSave(...args)
    const activeTab = notes.activeTabPath
      ? notes.tabs.find((tab) => tab.entry.path === notes.activeTabPath)
      : null
    if (activeTab) {
      await loadModifiedFilesForRepository(vaultPathForEntry(activeTab.entry, resolvedPath), {
        includeStats: isChangesSelection,
      })
    }
    recordAutoGitActivity()
    return result
  }, [
    flushPendingEditorContentRef,
    flushPendingRawContentRef,
    handleAppSave,
    isChangesSelection,
    loadModifiedFilesForRepository,
    notes.activeTabPath,
    notes.tabs,
    recordAutoGitActivity,
    resolvedPath,
  ])
}

type OpenNoteTabs = MainAppCommitFlow['notes']['tabs']

function activeTabFor(tabs: OpenNoteTabs, activePath: string | null) {
  return activePath ? tabs.find((tab) => tab.entry.path === activePath) : null
}

async function saveActiveTabThroughMock(activePath: string, activeTab: OpenNoteTabs[number], resolvedPath: string) {
  const saveNoteContent = window.__mockHandlers?.save_note_content
  const activeVaultPath = vaultPathForEntry(activeTab.entry, resolvedPath)
  if (typeof saveNoteContent === 'function') {
    await Promise.resolve(saveNoteContent({ path: activePath, content: activeTab.content, vaultPath: activeVaultPath }))
  } else {
    await mockInvoke('save_note_content', { path: activePath, content: activeTab.content, vaultPath: activeVaultPath })
  }
}

function useAutoGitTestBridge(ctx: MainAppCommitFlow) {
  const { refreshGitModifiedFiles, notes, recordAutoGitActivity, resolvedPath } = ctx
  const seedAutoGitSavedChange = useCallback(async () => {
    if (isTauri()) {
      throw new Error('seedAutoGitSavedChange is only available in browser smoke tests')
    }

    const activePath = notes.activeTabPath
    const activeTab = activeTabFor(notes.tabs, activePath)
    if (!activePath || !activeTab) {
      throw new Error('No active note is available for the AutoGit test bridge')
    }

    await saveActiveTabThroughMock(activePath, activeTab, resolvedPath)
    await refreshGitModifiedFiles()
    recordAutoGitActivity()
  }, [refreshGitModifiedFiles, notes.activeTabPath, notes.tabs, recordAutoGitActivity, resolvedPath])

  useEffect(() => {
    window.__laputaTest = {
      ...window.__laputaTest,
      activeTabPath: notes.activeTabPath,
      seedAutoGitSavedChange,
    }

    return () => {
      if (window.__laputaTest?.seedAutoGitSavedChange === seedAutoGitSavedChange) {
        delete window.__laputaTest.seedAutoGitSavedChange
      }
    }
  }, [notes.activeTabPath, seedAutoGitSavedChange])
}

export function useMainAppTrackedEditing(ctx: MainAppCommitFlow) {
  const { recordAutoGitActivity } = ctx
  const handleAppContentChange = ctx.appSave.handleContentChange
  const handleTrackedContentChange = useCallback((path: string, content: string) => {
    recordAutoGitActivity()
    handleAppContentChange(path, content)
  }, [handleAppContentChange, recordAutoGitActivity])
  const handleTrackedSave = useTrackedSave(ctx)
  useAutoGitTestBridge(ctx)
  return { ...ctx, handleTrackedContentChange, handleTrackedSave }
}
