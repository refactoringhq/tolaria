import type { MainAppContext } from "../../hooks/main-app/useMainAppPublishedContext";
import type { WebSyncInputs } from "../../hooks/useWebSyncState";
import { trackVaultExportStarted } from "../../lib/account/accountAnalytics";
import { downloadVaultZip } from "../../lib/account/vaultExport";
import { translate } from "../../lib/i18n";
import { INBOX_SELECTION } from "../../utils/organizationWorkflow";
import { DeletedNotePane } from "../deleted-notes/DeletedNotePane";
import { DeletedNotesList } from "../deleted-notes/DeletedNotesList";
import { SharedNotesCorner } from "../shared-notes/SharedNotesCorner";
import { SharedNotesList } from "../shared-notes/SharedNotesList";
import {
	SidebarUtilityRow,
	SidebarWorkspaceHeader,
} from "../sidebar/SidebarChrome";
import { vaultLabelAt } from "../status-bar/vaultLabel";
import { AccountButton } from "../web-chrome/AccountButton";
import { SidebarPill } from "../web-chrome/WebSyncPills";
import { SharedVaultNote, WebVaultMenu } from "../web-chrome/WebVaultMenu";

function webSyncInputs(ctx: MainAppContext): WebSyncInputs {
	return {
		isOffline: ctx.networkStatus.isOffline,
		isReloading: ctx.vault.isReloading || ctx.isVaultContentLoading,
		locale: ctx.appLocale,
	};
}

async function exportVault(ctx: MainAppContext): Promise<void> {
	const started = await downloadVaultZip();
	if (started) trackVaultExportStarted();
	ctx.setToastMessage(
		translate(
			ctx.appLocale,
			started ? "webVaultMenu.exportStarted" : "webVaultMenu.exportLoggedOut",
		),
	);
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
			onOpenDialog={ctx.setWebDialog}
			onOpenDeletedNotes={ctx.openDeletedNotes}
			onExport={() => void exportVault(ctx)}
			locale={appLocale}
		/>
	);
}

/** The desktop's sidebar chrome in a browser: its own vault menu, and the account instead of Git's sync. */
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
				leading={
					<>
						<SidebarPill {...webSyncInputs(ctx)} />
						<AccountButton locale={appLocale} />
					</>
				}
				onOpenSettings={ctx.handleOpenSettings}
				onContribute={ctx.openFeedback}
				onDiscord={() => ctx.openDiscord("sidebar")}
			/>
		),
	};
}

/** "Recently deleted" and the note chosen there, in the places of the note list and the editor (TOL-642). */
function deletedNotes(ctx: MainAppContext) {
	const { appLocale, handleSetSelection, resolvedPath, vault } = ctx;
	return {
		deletedList: (
			<DeletedNotesList
				entries={ctx.visibleEntries}
				sidebarCollapsed={!ctx.sidebarVisible}
				onLeave={() => handleSetSelection(INBOX_SELECTION)}
				locale={appLocale}
			/>
		),
		deletedNote: (
			<DeletedNotePane
				app={{
					vaultPath: resolvedPath,
					reloadVault: vault.reloadVault,
					reloadFolders: vault.reloadFolders,
					onSelect: handleSetSelection,
					onOpenNote: ctx.notes.handleReplaceActiveTab,
					onToast: ctx.setToastMessage,
				}}
				locale={appLocale}
			/>
		),
	};
}

/** What a browser window shows besides the panes; the desktop app's window shows none of it. */
export function browserWindow(ctx: MainAppContext) {
	if (!ctx.webShell) return undefined;
	return {
		...deletedNotes(ctx),
		corner: (
			<SharedNotesCorner
				sync={webSyncInputs(ctx)}
				onOpenSettings={ctx.handleOpenSettings}
			/>
		),
		sharedList: (
			<SharedNotesList
				entries={ctx.visibleEntries}
				activePath={ctx.activeTabEntry?.path ?? null}
				onOpenNote={ctx.notes.handleSelectNote}
				onOpenSettings={ctx.handleOpenSettings}
				locale={ctx.appLocale}
			/>
		),
	};
}

export function webWorkspaceNotices(ctx: MainAppContext) {
	if (!ctx.webShell) return undefined;
	return {
		sync: webSyncInputs(ctx),
		webDialog: ctx.webDialog,
		onWebDialogChange: ctx.setWebDialog,
		onExport: () => void exportVault(ctx),
	};
}
