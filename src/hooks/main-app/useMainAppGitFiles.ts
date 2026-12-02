import { useMemo } from 'react'
import { activeVaultModifiedFiles, mergeModifiedFiles } from '../../utils/appOrchestration'
import { countVisibleModifiedFiles, filterModifiedFilesToEntries } from '../../utils/scopedModifiedFiles'
import { useGitFileWorkflows } from '../useGitFileWorkflows'
import type { MainAppWorkspaceActions } from './useMainAppWorkspaceActions'

export type MainAppGitFiles = ReturnType<typeof useMainAppGitFiles>
type MainAppModifiedFiles = ReturnType<typeof useMainAppModifiedFiles>

function useMainAppModifiedFiles(ctx: MainAppWorkspaceActions) {
  const { gitSurfaces, resolvedPath, vault, pinnedSavedView } = ctx
  const allGitModifiedFiles = useMemo(
    () => mergeModifiedFiles(
      gitSurfaces.allModifiedFiles,
      activeVaultModifiedFiles(vault.modifiedFiles, resolvedPath),
    ),
    [gitSurfaces.allModifiedFiles, resolvedPath, vault.modifiedFiles],
  )
  const selectedChangesModifiedFiles = gitSurfaces.changesModifiedFiles
  const scopedChangesModifiedFiles = useMemo(
    () => filterModifiedFilesToEntries(selectedChangesModifiedFiles, pinnedSavedView.scopedEntries, resolvedPath, !!pinnedSavedView.pinnedView),
    [pinnedSavedView.pinnedView, pinnedSavedView.scopedEntries, resolvedPath, selectedChangesModifiedFiles],
  )
  const gitModifiedCount = countVisibleModifiedFiles({
    files: allGitModifiedFiles,
    entries: pinnedSavedView.scopedEntries,
    fallbackVaultPath: resolvedPath,
    enabled: ctx.gitFeaturesEnabled,
    shouldScope: !!pinnedSavedView.pinnedView,
  })
  return {
    ...ctx, allGitModifiedFiles, selectedChangesModifiedFiles, scopedChangesModifiedFiles, gitModifiedCount,
    commitModifiedFiles: gitSurfaces.commitModifiedFiles, changesRepositoryPath: gitSurfaces.changesRepositoryPath,
  }
}

function gitFileWorkflowOptions(ctx: MainAppModifiedFiles): Parameters<typeof useGitFileWorkflows>[0] {
  const { notes } = ctx
  return {
    activeTabPath: notes.activeTabPath,
    allGitModifiedFiles: ctx.allGitModifiedFiles,
    changesRepositoryPath: ctx.changesRepositoryPath,
    effectiveSelection: ctx.effectiveSelection,
    entriesByPath: ctx.entriesByPath,
    historyRepositoryPath: ctx.gitSurfaces.historyRepositoryPath,
    loadModifiedFilesForRepository: ctx.loadModifiedFilesForRepository,
    onCloseAllTabs: notes.closeAllTabs,
    onOpenTabWithContent: notes.openTabWithContent,
    onReplaceActiveTab: notes.handleReplaceActiveTab,
    onSelectNote: notes.handleSelectNote,
    reloadVault: ctx.vault.reloadVault,
    resolvedPath: ctx.resolvedPath,
    selectedChangesModifiedFiles: ctx.selectedChangesModifiedFiles,
    setToastMessage: ctx.setToastMessage,
    tabs: notes.tabs,
    vaultEntries: ctx.vault.entries,
    visibleEntries: ctx.visibleEntries,
  }
}

export function useMainAppGitFiles(ctx: MainAppWorkspaceActions) {
  const modified = useMainAppModifiedFiles(ctx)
  const workflows = useGitFileWorkflows(gitFileWorkflowOptions(modified))
  return { ...modified, ...workflows }
}
