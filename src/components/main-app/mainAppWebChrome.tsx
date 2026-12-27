import type { MainAppContext } from "../../hooks/main-app/useMainAppPublishedContext";
import type { WebSyncInputs } from "../../hooks/useWebSyncState";
import {
	SidebarUtilityRow,
	SidebarWorkspaceHeader,
} from "../sidebar/SidebarChrome";
import { vaultLabelAt } from "../status-bar/vaultLabel";
import { SidebarSyncPill, WindowSyncPill } from "../web-chrome/WebSyncPills";
import { SharedVaultNote, WebVaultMenu } from "../web-chrome/WebVaultMenu";

function webSyncInputs(ctx: MainAppContext): WebSyncInputs {
	return {
		isOffline: ctx.networkStatus.isOffline,
		isReloading: ctx.vault.isReloading || ctx.isVaultContentLoading,
		locale: ctx.appLocale,
	};
}

function webVaultMenu(ctx: MainAppContext) {
	const { appLocale, resolvedPath, vaultSwitcher } = ctx;
	return (
		<WebVaultMenu
			vaultLabel={vaultLabelAt(
				vaultSwitcher.allVaults,
				resolvedPath,
				appLocale,
			)}
			open={ctx.workspacePickerOpen}
			onOpenChange={ctx.setWorkspacePickerOpen}
			onOpenSharing={ctx.setSharingDialog}
			locale={appLocale}
		/>
	);
}

/** The desktop's sidebar chrome in a browser: its own vault menu, and a sync pill without Git. */
export function webSidebarChrome(ctx: MainAppContext) {
	const { appLocale } = ctx;
	return {
		workspaceHeader: (
			<SidebarWorkspaceHeader
				locale={appLocale}
				onSearch={ctx.dialogs.openSearch}
				onCreateNote={() => ctx.createNoteInPinnedView()}
				vaultMenu={webVaultMenu(ctx)}
				note={<SharedVaultNote locale={appLocale} />}
			/>
		),
		utilities: (
			<SidebarUtilityRow
				locale={appLocale}
				sync={<SidebarSyncPill {...webSyncInputs(ctx)} />}
				onOpenSettings={ctx.handleOpenSettings}
				onContribute={ctx.openFeedback}
				onDiscord={() => ctx.openDiscord("sidebar")}
			/>
		),
	};
}

/** What a browser window shows besides the panes; the desktop app's window shows none of it. */
export function browserWindow(ctx: MainAppContext) {
	if (!ctx.webShell) return undefined;
	return { syncPill: <WindowSyncPill {...webSyncInputs(ctx)} /> };
}

export function webWorkspaceNotices(ctx: MainAppContext) {
	if (!ctx.webShell) return undefined;
	return {
		sync: webSyncInputs(ctx),
		sharingDialog: ctx.sharingDialog,
		onSharingDialogChange: ctx.setSharingDialog,
	};
}
