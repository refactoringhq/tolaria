import {
	useWebConflictCopy,
	type WebSyncInputs,
} from "../../hooks/useWebSyncState";
import { type SharingDialog, SharingDialogs } from "../sharing/SharingDialogs";
import { ConflictCopyNotice } from "./ConflictCopyNotice";
import { RejectedOfflineEditNotice } from "./RejectedOfflineEditNotice";
import { SyncAnnouncement } from "./WebSyncPills";

export interface WebWorkspaceNoticesProps {
	sync: WebSyncInputs;
	sharingDialog: SharingDialog;
	onSharingDialogChange: (dialog: SharingDialog) => void;
}

/** The web's dialogs and notices about syncing and sharing: always there, whatever is on screen. */
export function WebWorkspaceNotices({
	sync,
	sharingDialog,
	onSharingDialogChange,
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
			<SharingDialogs
				dialog={sharingDialog}
				onDialogChange={onSharingDialogChange}
				locale={locale}
			/>
		</>
	);
}
