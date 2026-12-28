import { useState } from "react";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { useLatestRef } from "../../hooks/useLatestRef";
import { trackDeletedNoteRestored } from "../../lib/deletedNotes/deletedNotesAnalytics";
import {
	closeDeletedNote,
	deletedNotesChanged,
} from "../../lib/deletedNotes/deletedNotesStore";
import { backText } from "../../lib/deletedNotes/deletedNotesText";
import { restoreDeletedNote } from "../../lib/deletedNotes/restoreDeletedNote";
import { type AppLocale, translate } from "../../lib/i18n";
import { noteHistoryClient } from "../../lib/noteHistory/noteHistoryClient";
import type { ToastContent } from "../../lib/toastContent";
import type { SidebarSelection, VaultEntry } from "../../types";

/** What the app does with a note that came back. The reloads answer with nothing when they fail. */
export interface RestoreActions {
	/** The vault, the way its folders name it. */
	vaultPath: string;
	reloadVault: () => Promise<VaultEntry[]>;
	reloadFolders: () => Promise<unknown>;
	onSelect: (selection: SidebarSelection) => void;
	onOpenNote: (entry: VaultEntry) => unknown;
	onToast: (toast: ToastContent) => void;
}

type RestoreOutcome = "restored" | "taken" | "failed";

async function restore(note: DeletedNote): Promise<RestoreOutcome> {
	const client = noteHistoryClient();
	if (!client) return "failed";
	return restoreDeletedNote(client, note).catch(() => "failed" as const);
}

/** The note in the vault's list. A reload already on its way may be from before it was back. */
async function restoredEntry(
	{ path }: DeletedNote,
	reloadVault: RestoreActions["reloadVault"],
): Promise<VaultEntry | undefined> {
	const isRestored = (entry: VaultEntry) => entry.path === path;
	return (
		(await reloadVault()).find(isRestored) ??
		(await reloadVault()).find(isRestored)
	);
}

function folderPath({ path }: DeletedNote): string {
	return path.split("/").slice(0, -1).join("/");
}

/** Leaves the list for the note's folder, with the note open. */
async function showRestored(
	note: DeletedNote,
	app: RestoreActions,
): Promise<void> {
	const [entry] = await Promise.all([
		restoredEntry(note, app.reloadVault),
		app.reloadFolders(),
	]);
	app.onSelect({
		kind: "folder",
		path: folderPath(note),
		rootPath: app.vaultPath,
	});
	// Fresh from the server the note names its vault, which no list shows where there is only one.
	if (entry) app.onOpenNote({ ...entry, workspace: undefined });
	closeDeletedNote();
}

function problemText(
	outcome: Exclude<RestoreOutcome, "restored">,
	{ title }: DeletedNote,
	locale: AppLocale,
): string {
	return outcome === "taken"
		? translate(locale, "deletedNotes.taken", { title })
		: translate(locale, "deletedNotes.restoreFailed", { title });
}

/** "Restore": the note comes back with its folder, and is opened there. */
export function useDeletedNoteRestore(app: RestoreActions, locale: AppLocale) {
	const [restoring, setRestoring] = useState(false);
	const latest = useLatestRef(app);
	const run = async (note: DeletedNote) => {
		setRestoring(true);
		const outcome = await restore(note);
		if (outcome === "restored") {
			trackDeletedNoteRestored(note, new Date());
			await showRestored(note, latest.current);
			deletedNotesChanged();
			latest.current.onToast(backText(note, locale));
		} else {
			latest.current.onToast({ text: problemText(outcome, note, locale) });
		}
		setRestoring(false);
	};
	return { restoring, restore: run };
}
