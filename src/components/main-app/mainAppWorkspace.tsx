import type { MainAppContext } from "../../hooks/main-app/useMainAppPublishedContext";
import { AppPreferencesProvider } from "../../hooks/useAppPreferences";
import { AppSideAiWorkspace } from "../AppSideAiWorkspace";
import { WorkspaceSidebarUtilities } from "../AppWorkspaceChrome";
import { AppWorkspacePanes } from "../AppWorkspacePanes";
import { AppWorkspaceStatus } from "../AppWorkspaceStatus";
import { DeleteProgressNotice } from "../DeleteProgressNotice";
import { BacklinkWorkspace } from "../inspector/BacklinkPreview";
import { SidebarWorkspaceHeader } from "../sidebar/SidebarChrome";
import { VaultMenu } from "../status-bar/VaultMenu";
import { createWorkspaceVaultMenu } from "../status-bar/workspaceVaultMenu";
import { Toast } from "../Toast";
import { renderMainAppDialogs } from "./mainAppDialogs";
import { mainAppEditorProps } from "./mainAppEditorProps";
import {
	mainAppAiProps,
	mainAppListProps,
	mainAppNoteActionsProps,
	mainAppSidebarProps,
} from "./mainAppPaneProps";
import { mainAppStatusProps } from "./mainAppStatusProps";
import { browserWindow, webSidebarChrome } from "./mainAppWebChrome";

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
			vaultPath={ctx.activeEditorVaultPath}
			vaultPaths={ctx.writableVaultPaths}
			locale={ctx.appLocale}
		/>
	);
}

function desktopSidebarChrome(ctx: MainAppContext) {
	const workspaceHeader = (
		<SidebarWorkspaceHeader
			locale={ctx.appLocale}
			onSearch={ctx.dialogs.openSearch}
			onCreateNote={() => ctx.createNoteInPinnedView()}
			vaultMenu={
				<VaultMenu
					{...createMainAppVaultMenu(ctx)}
					open={ctx.workspacePickerOpen}
					onOpenChange={ctx.setWorkspacePickerOpen}
				/>
			}
		/>
	);
	const utilities = (
		<WorkspaceSidebarUtilities
			onOpenSettings={ctx.handleOpenSettings}
			onContribute={ctx.openFeedback}
			onDiscord={() => ctx.openDiscord("sidebar")}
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
	);
	return { workspaceHeader, utilities };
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
	});
}

function renderWorkspacePanes(ctx: MainAppContext) {
	const aiWorkspaceSurface = renderAiWorkspaceSurface(ctx);
	const sidebarChrome = ctx.webShell
		? webSidebarChrome(ctx)
		: desktopSidebarChrome(ctx);
	return (
		<AppWorkspacePanes
			primaryWindow={!ctx.secondaryWindow}
			browserWindow={browserWindow(ctx)}
			collectionLayout={ctx.collectionLayout}
			noteOpen={Boolean(ctx.activeTab)}
			layout={ctx.layout}
			highlightedPane={ctx.aiActivity.highlightElement}
			onCollapseSidebar={ctx.handleCollapseSidebar}
			canReorderSavedViews={ctx.canReorderSavedViews}
			pluralizeTypeLabels={ctx.settings.sidebar_type_pluralization_enabled}
			sidebar={mainAppSidebarProps(ctx, sidebarChrome)}
			list={mainAppListProps(ctx)}
			noteActions={mainAppNoteActionsProps(ctx)}
			editor={mainAppEditorProps(ctx, aiWorkspaceSurface)}
			ai={mainAppAiProps(ctx)}
		/>
	);
}

function backlinkWorkspace(ctx: MainAppContext) {
	return {
		root: ctx.webShell ? "" : ctx.resolvedPath,
		locale: ctx.appLocale,
		writable: ctx.writableVaultPaths,
		unsaved: ctx.vault.unsavedPaths,
		saved(path: string, content: string) {
			ctx.notes.setTabs((tabs) =>
				tabs.map((tab) =>
					tab.entry.path === path ? { ...tab, content } : tab,
				),
			);
			ctx.vaultBridge.handleAgentFileModified(path);
			ctx.recordAutoGitActivity();
		},
	};
}

export function renderMainAppWorkspace(ctx: MainAppContext) {
	return (
		<AppPreferencesProvider
			appLocale={ctx.appLocale}
			dateDisplayFormat={ctx.dateDisplayFormat}
			firstDayOfWeek={ctx.firstDayOfWeek}
		>
			<div className="app-shell">
				<BacklinkWorkspace.Provider value={backlinkWorkspace(ctx)}>
					{renderWorkspacePanes(ctx)}
				</BacklinkWorkspace.Provider>
				<AppWorkspaceStatus {...mainAppStatusProps(ctx)} />
				<DeleteProgressNotice count={ctx.deleteActions.pendingDeleteCount} />
				<Toast
					message={ctx.toastMessage}
					onDismiss={() => ctx.setToastMessage(null)}
				/>
				{renderMainAppDialogs(ctx)}
			</div>
		</AppPreferencesProvider>
	);
}
