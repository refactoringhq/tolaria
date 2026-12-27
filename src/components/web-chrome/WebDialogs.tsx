import { useAccount } from "../../hooks/useAccount";
import type { AppLocale } from "../../lib/i18n";
import { type SharingDialog, SharingDialogs } from "../sharing/SharingDialogs";
import { RenameVaultDialog } from "./RenameVaultDialog";

/** The dialogs the web's vault menu opens, one at a time. */
export type WebDialog = SharingDialog | "renameVault";

interface WebDialogsProps {
	dialog: WebDialog;
	onDialogChange: (dialog: WebDialog) => void;
	locale: AppLocale;
}

export function WebDialogs({
	dialog,
	onDialogChange,
	locale,
}: WebDialogsProps) {
	const { account } = useAccount();
	return (
		<>
			<SharingDialogs
				dialog={dialog === "renameVault" ? "none" : dialog}
				onDialogChange={onDialogChange}
				locale={locale}
			/>
			{account?.vault && (
				<RenameVaultDialog
					open={dialog === "renameVault"}
					vault={account.vault}
					onClose={() => onDialogChange("none")}
					locale={locale}
				/>
			)}
		</>
	);
}
