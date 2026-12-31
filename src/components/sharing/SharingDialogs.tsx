import { useSyncExternalStore } from "react";
import type { AppLocale } from "../../lib/i18n";
import {
	isLeavingShare,
	subscribeLeavingShare,
} from "../../lib/sharing/leavingShare";
import { wasLinkVisitor } from "../../lib/sharing/vaultAccess";
import { AccessRevokedDialog } from "./AccessRevokedDialog";
import { LeaveShareDialog } from "./LeaveShareDialog";
import { LinkTurnedOff } from "./LinkTurnedOff";
import { ShareDialog } from "./ShareDialog";
import { SharedWithMeDialog } from "./SharedWithMeDialog";
import { useSharingEntry } from "./useSharingEntry";

export type SharingDialog = "none" | "sharedWithMe" | "shareVault";

interface SharingDialogsProps {
	dialog: SharingDialog;
	onDialogChange: (dialog: SharingDialog) => void;
	locale: AppLocale;
}

/**
 * What the web app says about sharing (TOL-237): the notes shared with the user, sharing the
 * own vault, the question before a share is given up, and the notice when one is taken back while
 * it is open. The server ends both in the same way, so the notice waits while the question is open.
 */
export function SharingDialogs({
	dialog,
	onDialogChange,
	locale,
}: SharingDialogsProps) {
	const { available, ownVaultId, revoked } = useSharingEntry();
	const leaving = useSyncExternalStore(subscribeLeavingShare, isLeavingShare);
	if (!available) return null;
	const close = (open: boolean) => {
		if (!open) onDialogChange("none");
	};
	return (
		<>
			<SharedWithMeDialog
				open={dialog === "sharedWithMe"}
				onOpenChange={close}
				onShareVault={
					ownVaultId ? () => onDialogChange("shareVault") : undefined
				}
				locale={locale}
			/>
			{ownVaultId && (
				<ShareDialog
					open={dialog === "shareVault"}
					onOpenChange={close}
					vaultId={ownVaultId}
					notePath={null}
					locale={locale}
				/>
			)}
			{revoked && wasLinkVisitor() ? (
				<LinkTurnedOff locale={locale} />
			) : (
				<AccessRevokedDialog
					open={revoked && !leaving && dialog !== "sharedWithMe"}
					onShowSharedWithMe={() => onDialogChange("sharedWithMe")}
					locale={locale}
				/>
			)}
			<LeaveShareDialog locale={locale} />
		</>
	);
}
