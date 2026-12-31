import {
	useWebConflictCopy,
	type WebSyncInputs,
} from "../../hooks/useWebSyncState";
import { ConflictCopyNotice } from "./ConflictCopyNotice";
import { InvitationWelcome } from "./InvitationWelcome";
import { RejectedOfflineEditNotice } from "./RejectedOfflineEditNotice";
import { type WebDialog, WebDialogs } from "./WebDialogs";
import { SyncAnnouncement } from "./WebSyncPills";

export interface WebWorkspaceNoticesProps {
	sync: WebSyncInputs;
	webDialog: WebDialog;
	onWebDialogChange: (dialog: WebDialog) => void;
}

/** The web's own dialogs and its notices about syncing: always there, whatever is on screen. */
export function WebWorkspaceNotices({
	sync,
	webDialog,
	onWebDialogChange,
}: WebWorkspaceNoticesProps) {
	const { path, message } = useWebConflictCopy();
	const { locale } = sync;
	return (
		<>
			<SyncAnnouncement {...sync} />
			<ConflictCopyNotice
				conflictCopy={path}
				message={message}
				locale={locale}
			/>
			<RejectedOfflineEditNotice locale={locale} />
			<InvitationWelcome locale={locale} />
			<WebDialogs
				dialog={webDialog}
				onDialogChange={onWebDialogChange}
				locale={locale}
			/>
		</>
	);
}
