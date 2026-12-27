import { useState } from "react";
import { SharedVaultNote, WebVaultMenu } from "../web-chrome/WebVaultMenu";
import { type SharingDialog, SharingDialogs } from "./SharingDialogs";

/** The web's vault menu with the dialogs it opens, wired as the app's window wires them. */
export function VaultMenuHarness() {
	const [open, setOpen] = useState(false);
	const [dialog, setDialog] = useState<SharingDialog>("none");
	return (
		<>
			<WebVaultMenu
				vaultLabel="My vault"
				open={open}
				onOpenChange={setOpen}
				onOpenSharing={setDialog}
				locale="en"
			/>
			<SharedVaultNote locale="en" />
			<SharingDialogs dialog={dialog} onDialogChange={setDialog} locale="en" />
		</>
	);
}
