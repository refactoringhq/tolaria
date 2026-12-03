import type { ComponentProps } from 'react'
import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import type { AppWorkspaceStatus } from '../AppWorkspaceStatus'
import type { createWorkspaceVaultMenu } from '../status-bar/workspaceVaultMenu'

type StatusProps = ComponentProps<typeof AppWorkspaceStatus>
type WorkspaceVaultMenu = ReturnType<typeof createWorkspaceVaultMenu>

function statusBarGitProps(ctx: MainAppContext) {
  const { autoSync, gitSurfaces, conflictFlow } = ctx
  return {
    onClickPending: () => ctx.handleSetSelection({ kind: 'filter', filter: 'changes' }),
    onClickPulse: () => ctx.handleSetSelection({ kind: 'filter', filter: 'pulse' }),
    onCommitPush: ctx.handleCommitPush,
    commitActionPending: ctx.commitFlow.isOpeningCommitDialog,
    gitFeaturesEnabled: ctx.gitFeaturesEnabled,
    onInitializeGit: ctx.gitSetup.openGitSetupDialog,
    isOffline: ctx.networkStatus.isOffline,
    isGitVault: ctx.isGitVault,
    syncStatus: autoSync.syncStatus,
    lastSyncTime: autoSync.lastSyncTime,
    conflictCount: autoSync.conflictFiles.length,
    remoteStatus: autoSync.remoteStatus,
    repositories: ctx.gitRepositories,
    selectedRepositoryPath: gitSurfaces.syncRepositoryPath,
    onRepositoryChange: gitSurfaces.setSyncRepositoryPath,
    onTriggerSync: ctx.handlePullSelectedRepository,
    onPullAndPush: ctx.handlePullAndPushSelectedRepository,
    onOpenConflictResolver: conflictFlow.handleOpenConflictResolver,
  }
}

function statusBarProps(ctx: MainAppContext, workspaceVaultMenu: WorkspaceVaultMenu): StatusProps['statusBar'] {
  const { zoom, mcpSetupDialog } = ctx
  return {
    ...workspaceVaultMenu,
    noteCount: ctx.visibleEntries.length,
    modifiedCount: ctx.gitModifiedCount,
    onOpenSettings: ctx.handleOpenSettings,
    onOpenFeedback: ctx.openFeedback,
    onOpenDocs: ctx.openDocs,
    ...statusBarGitProps(ctx),
    zoomLevel: zoom.zoomLevel,
    themeMode: ctx.documentThemeMode,
    onZoomReset: zoom.zoomReset,
    onToggleThemeMode: ctx.handleToggleThemeMode,
    buildNumber: ctx.buildNumber,
    onCheckForUpdates: ctx.handleCheckForUpdates,
    aiFeaturesEnabled: ctx.aiFeaturesEnabled,
    mcpStatus: mcpSetupDialog.status,
    onInstallMcp: mcpSetupDialog.openDialog,
  }
}

export function mainAppStatusProps(ctx: MainAppContext, workspaceVaultMenu: WorkspaceVaultMenu): StatusProps {
  const { gitSetup, appLocale } = ctx
  return {
    desktopSidebar: ctx.showDesktopSidebarChrome,
    primaryDesktopWindow: ctx.showPrimaryDesktopChrome,
    vaultReloading: ctx.vault.isReloading,
    vaultContentLoading: ctx.isVaultContentLoading,
    settingsLoaded: ctx.settingsLoaded,
    updaterAvailable: ctx.platformCapabilities.updater,
    update: { status: ctx.updateStatus, actions: ctx.updateActions, locale: appLocale },
    rename: { renames: ctx.detectedRenames, onUpdate: ctx.handleUpdateWikilinks, onDismiss: ctx.handleDismissRenames },
    gitFeaturesEnabled: ctx.gitFeaturesEnabled,
    addRemote: {
      vaultPath: ctx.sidebarSync.syncRepositoryPath,
      isGitVault: ctx.isGitVault,
      refreshRemote: ctx.refreshRemoteStatusForRepository,
    },
    gitSetup: {
      open: gitSetup.shouldShowGitSetupDialog,
      onInitGit: gitSetup.handleInitGitRepo,
      onDismiss: gitSetup.dismissGitSetupDialog,
      onNeverForVault: gitSetup.neverForVaultGitSetupDialog,
    },
    statusBar: statusBarProps(ctx, workspaceVaultMenu),
  }
}
