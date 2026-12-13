import { AppPreferencesProvider } from '../../hooks/useAppPreferences'
import type { MainAppContext } from '../../hooks/main-app/useMainAppPublishedContext'
import { AppSideAiWorkspace } from '../AppSideAiWorkspace'
import { WorkspaceSidebarUtilities } from '../AppWorkspaceChrome'
import { AppWorkspacePanes } from '../AppWorkspacePanes'
import { AppWorkspaceStatus } from '../AppWorkspaceStatus'
import { DeleteProgressNotice } from '../DeleteProgressNotice'
import { SidebarWorkspaceHeader } from '../sidebar/SidebarChrome'
import { createWorkspaceVaultMenu } from '../status-bar/workspaceVaultMenu'
import { Toast } from '../Toast'
import { renderMainAppDialogs } from './mainAppDialogs'
import { mainAppEditorProps } from './mainAppEditorProps'
import { mainAppAiProps, mainAppListProps, mainAppNoteActionsProps, mainAppSidebarProps } from './mainAppPaneProps'
import { mainAppStatusProps } from './mainAppStatusProps'
import { aiVaultPathsForRun } from '../../utils/workspaces'

type WorkspaceVaultMenu = ReturnType<typeof createWorkspaceVaultMenu>

function renderAiWorkspaceSurface(ctx: MainAppContext) {
  return (
    <AppSideAiWorkspace
      activeTab={ctx.activeTab}
      tabs={ctx.notes.tabs}
      settings={ctx.settings}
      saveSettings={ctx.saveSettings}
      preferences={ctx.aiAgentPreferences}
      aiFeaturesEnabled={ctx.aiFeaturesEnabled}
      activeConversationId={ctx.lastAiWorkspaceConversationId}
      restoreVaultAiGuidance={ctx.restoreVaultAiGuidance}
      open={ctx.effectiveShowAIChat}
      aiAgentsStatus={ctx.aiAgentsStatus}
      conversationSettingsReady={ctx.settingsLoaded}
      entries={ctx.visibleEntries}
      noteList={ctx.aiNoteList}
      noteListFilter={ctx.aiNoteListFilter}
      onActiveConversationChange={ctx.handleActiveAiWorkspaceConversationChange}
      onActiveTargetChange={ctx.handleActiveAiWorkspaceTargetChange}
      onClose={ctx.closeAIChat}
      onOpenAiSettings={ctx.handleOpenAiSettings}
      onOpenNote={ctx.notes.handleNavigateWikilink}
      onUnsupportedAiPaste={ctx.setToastMessage}
      onFileCreated={ctx.vaultBridge.handleAgentFileCreated}
      onFileModified={ctx.vaultBridge.handleAgentFileModified}
      onVaultChanged={ctx.vaultBridge.handleAgentVaultChanged}
      vaultAiGuidanceStatus={ctx.vaultAiGuidanceStatus}
      vaultAiAccessOff={ctx.aiAccessOffVaultPaths.includes(ctx.activeEditorVaultPath)}
      vaultPath={ctx.activeEditorVaultPath}
      vaultPaths={aiVaultPathsForRun(ctx, ctx.activeEditorVaultPath)}
      locale={ctx.appLocale}
    />
  )
}

function renderSidebarChrome(ctx: MainAppContext, workspaceVaultMenu: WorkspaceVaultMenu) {
  const workspaceHeader = (
    <SidebarWorkspaceHeader
      locale={ctx.appLocale}
      onSearch={ctx.dialogs.openSearch}
      onCreateNote={() => ctx.createNoteInPinnedView()}
      vaultMenu={{
        ...workspaceVaultMenu,
        open: ctx.workspacePickerOpen,
        onOpenChange: ctx.setWorkspacePickerOpen,
      }}
    />
  )
  const utilities = (
    <WorkspaceSidebarUtilities
      onOpenSettings={ctx.handleOpenSettings}
      onContribute={ctx.openFeedback}
      onDiscord={() => ctx.openDiscord('sidebar')}
      sidebarSync={ctx.sidebarSync}
      autoSync={ctx.autoSync}
      repositoryActions={ctx.gitSurfaces}
      onSelect={ctx.handleSetSelection}
      syncMenu={{
        locale: ctx.appLocale,
        count: ctx.gitModifiedCount,
        canViewGit: ctx.isGitVault,
        offline: ctx.networkStatus.isOffline,
        repositories: ctx.gitRepositories,
      }}
    />
  )
  return { workspaceHeader, utilities }
}

function createMainAppVaultMenu(ctx: MainAppContext) {
  return createWorkspaceVaultMenu({
    vaultPath: ctx.resolvedPath,
    vaultSwitcher: ctx.vaultSwitcher,
    multiWorkspaceEnabled: ctx.multiWorkspaceEnabled,
    locale: ctx.appLocale,
    onOpenVaultSettings: ctx.handleOpenVaultSettings,
    onCloneVault: ctx.dialogs.openCloneVault,
    onCloneGettingStarted: ctx.cloneGettingStartedVault,
  })
}

function renderWorkspacePanes(ctx: MainAppContext, workspaceVaultMenu: WorkspaceVaultMenu) {
  const aiWorkspaceSurface = renderAiWorkspaceSurface(ctx)
  return (
    <AppWorkspacePanes
      desktopChrome={ctx.showPrimaryDesktopChrome}
      collectionLayout={ctx.collectionLayout}
      noteOpen={Boolean(ctx.activeTab)}
      layout={ctx.layout}
      highlightedPane={ctx.aiActivity.highlightElement}
      onCollapseSidebar={ctx.handleCollapseSidebar}
      desktopSidebar={ctx.showDesktopSidebarChrome}
      canReorderSavedViews={ctx.canReorderSavedViews}
      pluralizeTypeLabels={ctx.settings.sidebar_type_pluralization_enabled}
      sidebar={mainAppSidebarProps(ctx, renderSidebarChrome(ctx, workspaceVaultMenu))}
      list={mainAppListProps(ctx)}
      noteActions={mainAppNoteActionsProps(ctx)}
      editor={mainAppEditorProps(ctx, aiWorkspaceSurface)}
      ai={mainAppAiProps(ctx)}
    />
  )
}

export function renderMainAppWorkspace(ctx: MainAppContext) {
  const workspaceVaultMenu = createMainAppVaultMenu(ctx)
  return (
    <AppPreferencesProvider appLocale={ctx.appLocale} dateDisplayFormat={ctx.dateDisplayFormat}>
      <div className="app-shell">
        {renderWorkspacePanes(ctx, workspaceVaultMenu)}
        <AppWorkspaceStatus {...mainAppStatusProps(ctx, workspaceVaultMenu)} />
        <DeleteProgressNotice count={ctx.deleteActions.pendingDeleteCount} />
        <Toast message={ctx.toastMessage} onDismiss={() => ctx.setToastMessage(null)} />
        {renderMainAppDialogs(ctx)}
      </div>
    </AppPreferencesProvider>
  )
}
