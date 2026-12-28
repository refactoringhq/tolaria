import { useState } from "react";
import { type WebDialog, WebDialogs } from "../web-chrome/WebDialogs";
import { SharedVaultNote, WebVaultMenu } from "../web-chrome/WebVaultMenu";

/** The web's vault menu with the dialogs it opens, wired as the app's window wires them. */
export function VaultMenuHarness({
	onExport = () => {},
	onOpenDeletedNotes,
}: {
	onExport?: () => void;
	onOpenDeletedNotes?: () => void;
}) {
	const [open, setOpen] = useState(false);
	const [dialog, setDialog] = useState<WebDialog>("none");
	return (
		<>
			<WebVaultMenu
				vaultLabel="My vault"
				open={open}
				onOpenChange={setOpen}
				onOpenDialog={setDialog}
				onOpenDeletedNotes={onOpenDeletedNotes}
				onExport={onExport}
				locale="en"
			/>
			<SharedVaultNote locale="en" />
			<WebDialogs dialog={dialog} onDialogChange={setDialog} locale="en" />
		</>
	);
}
