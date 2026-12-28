import type { ComponentProps } from 'react'
import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import type { AppWorkspaceStatus } from '../AppWorkspaceStatus'
import { webWorkspaceNotices } from './mainAppWebChrome'

type StatusProps = ComponentProps<typeof AppWorkspaceStatus>

export function mainAppStatusProps(ctx: MainAppContext): StatusProps {
  const { gitSetup, appLocale } = ctx
  return {
    primaryDesktopWindow: !ctx.webShell && !ctx.secondaryWindow,
    web: webWorkspaceNotices(ctx),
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
  }
}
