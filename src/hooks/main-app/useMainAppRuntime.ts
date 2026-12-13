import { useCallback, useMemo } from 'react'
import type { SidebarSelection, VaultConfig } from '../../types'
import { noteWorkspaceContext, workspaceGitAvailability } from '../../utils/appWorkspaceContext'
import { isExplicitOrganizationEnabled, sanitizeSelectionForOrganization } from '../../utils/organizationWorkflow'
import { foldersForSidebar } from '../../utils/scopedFolders'
import { useAppVaultAiGuidance, useAppWorkspaceRuntime } from '../useAppWorkspaceRuntime'
import { useNeighborhoodHistoryBack, useSelectionSanitizer } from '../useNeighborhoodSelection'
import { usePinnedSavedView } from '../usePinnedSavedView'
import { useRecentVaultWrites } from '../useVaultWatcher'
import { useVisibleWorkspaceEntries } from '../useWorkspaceGraphState'
import type { MainAppAiWorkspace } from './useMainAppShell'

export type MainAppRuntime = ReturnType<typeof useMainAppRuntime>
export type MainAppSelectionState = ReturnType<typeof useMainAppSelectionState>

function useAppOrganizationSelection(
  selection: SidebarSelection,
  { inbox, updateConfig }: Pick<ReturnType<typeof useAppWorkspaceRuntime>['git'], 'updateConfig'> & Pick<VaultConfig, 'inbox'>,
) {
  const { explicitOrganization, noteListProperties = null } = inbox ?? {}
  const explicitOrganizationEnabled = isExplicitOrganizationEnabled(explicitOrganization)
  const effectiveSelection = sanitizeSelectionForOrganization(selection, explicitOrganization)
  const isChangesSelection = effectiveSelection.kind === 'filter' && effectiveSelection.filter === 'changes'
  const handleSaveExplicitOrganization = useCallback((enabled: boolean) => {
    updateConfig('inbox', { noteListProperties, explicitOrganization: enabled })
  }, [updateConfig, noteListProperties])
  return { explicitOrganizationEnabled, effectiveSelection, isChangesSelection, handleSaveExplicitOrganization }
}

function useWatchedVaultPaths(resolvedPath: string, visibleWorkspacePathList: string[] | null | undefined) {
  return useMemo(() => {
    if (visibleWorkspacePathList && visibleWorkspacePathList.length > 0) return visibleWorkspacePathList
    return resolvedPath.trim() ? [resolvedPath] : []
  }, [resolvedPath, visibleWorkspacePathList])
}

export function useMainAppRuntime(ctx: MainAppAiWorkspace) {
  const { resolvedPath, vaultSwitcher, settings, secondaryWindow, platformCapabilities, setToastMessage } = ctx
  const { graph, git, vault, gitRepositories, activeGitRepositoryPaths, gitSurfaces } = useAppWorkspaceRuntime({
    resolvedPath,
    vaultSwitcher,
    settings,
    secondaryWindow,
    gitAvailable: platformCapabilities.git,
    onToast: setToastMessage,
  })
  const { aiAccessOffVaultPaths, aiIsolatedRunVaultPaths, aiVaultPaths, graphDefaultWorkspacePath, inspectorWorkspaces, multiWorkspaceEnabled, visibleWorkspacePathList, writableVaultPaths } = graph
  const { setup, vaultConfig, updateConfig, gitFeaturesEnabled, automaticGitEnabled } = git
  const { noteCreationScope, noteLocationLoading } = noteWorkspaceContext({ graph, vault }, vaultSwitcher, resolvedPath)
  const { canAutoSync, automaticVaultPaths, isGitVault } = workspaceGitAvailability(git, activeGitRepositoryPaths)
  const vaultWorkspaceOrder = useMemo(
    () => vaultSwitcher.allVaults.map((vault) => vault.path),
    [vaultSwitcher.allVaults],
  )
  const watchedVaultPaths = useWatchedVaultPaths(resolvedPath, visibleWorkspacePathList)
  const visibleEntries = useVisibleWorkspaceEntries({
    entries: vault.entries,
    multiWorkspaceEnabled,
    visibleWorkspacePathList,
  })
  const pinnedSavedView = usePinnedSavedView(resolvedPath, vault.views, visibleEntries)
  const sidebarFolders = useMemo(
    () => foldersForSidebar(vault.folders, pinnedSavedView.scopedEntries, !!pinnedSavedView.pinnedView),
    [pinnedSavedView.pinnedView, pinnedSavedView.scopedEntries, vault.folders],
  )
  return {
    ...ctx, aiAccessOffVaultPaths, aiIsolatedRunVaultPaths, aiVaultPaths, graphDefaultWorkspacePath, inspectorWorkspaces, multiWorkspaceEnabled, writableVaultPaths,
    vaultConfig, updateConfig, gitFeaturesEnabled, automaticGitEnabled, gitSetup: setup, gitRepoState: setup.gitRepoState,
    vault, gitRepositories, activeGitRepositoryPaths, gitSurfaces,
    noteCreationScope, noteLocationLoading, canAutoSync, automaticVaultPaths, isGitVault, vaultWorkspaceOrder,
    watchedVaultPaths, visibleEntries, pinnedSavedView, sidebarFolders, runtimeMissingVaultPath: vault.unavailableVaultPath,
  }
}

export function useMainAppSelectionState(ctx: MainAppRuntime) {
  const { resolvedPath, watchedVaultPaths, aiFeaturesEnabled, vault, selection, vaultConfig, updateConfig } = ctx
  const {
    markInternalWrite: markRecentVaultWrite,
    filterExternalPaths: filterExternalVaultPaths,
  } = useRecentVaultWrites({
    vaultPath: resolvedPath,
    vaultPaths: watchedVaultPaths,
  })
  const {
    status: vaultAiGuidanceStatus,
    refresh: refreshVaultAiGuidance,
  } = useAppVaultAiGuidance(aiFeaturesEnabled, resolvedPath, vault.entries)
  const organization = useAppOrganizationSelection(selection, { inbox: vaultConfig.inbox, updateConfig })

  useSelectionSanitizer({
    effectiveSelection: organization.effectiveSelection,
    neighborhoodHistoryRef: ctx.neighborhoodHistoryRef,
    selection,
    selectionRef: ctx.selectionRef,
    setNoteListFilter: ctx.setNoteListFilter,
    setSelection: ctx.setSelection,
  })

  const handleNeighborhoodHistoryBack = useNeighborhoodHistoryBack({
    neighborhoodHistoryRef: ctx.neighborhoodHistoryRef,
    setSelection: ctx.handleSetSelection,
  })
  return {
    ...ctx, ...organization, markRecentVaultWrite, filterExternalVaultPaths,
    vaultAiGuidanceStatus, refreshVaultAiGuidance, handleNeighborhoodHistoryBack,
  }
}
