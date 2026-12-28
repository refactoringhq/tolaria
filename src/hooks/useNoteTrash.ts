import { type RefObject, useCallback, useMemo } from "react";
import { trackDeletionUndone } from "../lib/deletedNotes/deletedNotesAnalytics";
import {
	closeDeletedNote,
	deletedNotesChanged,
	shownDeletedNote,
} from "../lib/deletedNotes/deletedNotesStore";
import { askDeletedNotesSupport } from "../lib/deletedNotes/deletedNotesSupport";
import {
	type DeletionQuestion,
	deletedText,
	deletionQuestion,
	undoneText,
} from "../lib/deletedNotes/deletedNotesText";
import {
	bringBackNotes,
	type KeptNote,
	keepNotes,
	type ReturnedNote,
} from "../lib/deletedNotes/keptNotes";
import { type AppLocale, translate } from "../lib/i18n";
import { isWebDisconnected } from "../lib/offline/offlineMode";
import type { ToastContent } from "../lib/toastContent";
import { hasRemoteVault } from "../lib/vaultBackend";
import type { VaultEntry } from "../types";
import { useCurrentVault } from "./useCurrentVault";
import { useLatestRef } from "./useLatestRef";
import { useCanChangeVault } from "./useVaultAccess";

/** What deleting is like where deleted notes can come back (TOL-642). */
export interface NoteTrash {
	/** The question before these notes are deleted; null when they would be gone for good. */
	question: (paths: string[]) => Promise<DeletionQuestion | null>;
	/** Called while the notes are still there. Resolves with what to say once they are gone. */
	keep: (paths: string[]) => Promise<(() => ToastContent) | null>;
}

/** What of the app a note needs to come back to. */
export interface NoteTrashApp {
	entries: readonly VaultEntry[];
	openPath: string | null;
	locale: AppLocale;
	/** Saves what the editor still holds of the note. */
	flushNote: (path: string) => Promise<void>;
	putBackEntries: (entries: VaultEntry[]) => void;
	openNote: (entry: VaultEntry, content: string) => void;
	reloadVault: () => Promise<unknown>;
	reloadFolders: () => Promise<unknown>;
	onToast: (toast: ToastContent) => void;
}

interface TrashState extends NoteTrashApp {
	mayChange: boolean;
	/** For how long notes can be restored; null when no limit is known. */
	months: number | null;
}

interface Deletion {
	titles: string[];
	/** Null when the texts couldn't be read: then only the list of deleted notes has them. */
	kept: KeptNote[] | null;
	/** Which of the notes was open. */
	openPath: string | null;
}

/** The notes at these paths; null when one of them couldn't be restored later. */
async function restorableNotes(
	paths: readonly string[],
	{ entries, mayChange }: TrashState,
): Promise<VaultEntry[] | null> {
	const notes = entries.filter(
		({ path }) => paths.includes(path) && path.toLowerCase().endsWith(".md"),
	);
	if (!mayChange || notes.length !== paths.length) return null;
	return (await askDeletedNotesSupport()) ? notes : null;
}

async function questionBefore(
	paths: readonly string[],
	app: TrashState,
): Promise<DeletionQuestion | null> {
	const notes = await restorableNotes(paths, app);
	return (
		notes &&
		deletionQuestion(
			notes.map(({ title }) => title),
			app,
		)
	);
}

async function keepBefore(
	paths: readonly string[],
	app: TrashState,
): Promise<Deletion | null> {
	const openPath = paths.find((path) => path === app.openPath) ?? null;
	const flushed = openPath && app.flushNote(openPath).catch(() => undefined);
	const notes = await restorableNotes(paths, app);
	await flushed;
	return (
		notes && {
			titles: notes.map(({ title }) => title),
			kept: await keepNotes(notes),
			openPath,
		}
	);
}

function showReturned(
	returned: readonly ReturnedNote[],
	openPath: string | null,
	app: TrashState,
): void {
	app.putBackEntries(returned.map(({ entry }) => entry));
	const opened = returned.find(({ oldPath }) => oldPath === openPath);
	if (opened) app.openNote(opened.entry, opened.content);
	const shown = shownDeletedNote();
	if (returned.some(({ oldPath }) => oldPath === shown?.path))
		closeDeletedNote();
	deletedNotesChanged();
	if (isWebDisconnected()) return;
	void app.reloadVault();
	void app.reloadFolders();
}

/** Brings the notes back to where they were. The one that was open is open again. */
async function undo(
	kept: readonly KeptNote[],
	openPath: string | null,
	latest: RefObject<TrashState>,
): Promise<void> {
	const returned = await bringBackNotes(kept);
	const app = latest.current;
	app.onToast(undoneText(returned, kept.length, app.locale));
	if (returned.length === 0) return;
	trackDeletionUndone({ count: returned.length });
	showReturned(returned, openPath, app);
}

function deletedToast(
	{ titles, kept, openPath }: Deletion,
	latest: RefObject<TrashState>,
): ToastContent {
	const { locale } = latest.current;
	const text = deletedText(titles, locale);
	if (!kept) return { text };
	const run = () => void undo(kept, openPath, latest);
	return {
		text,
		action: { label: translate(locale, "deletedNotes.undo"), run },
	};
}

/** Undefined on the desktop, where deleting is final. */
export function useNoteTrash(app: NoteTrashApp): NoteTrash | undefined {
	const mayChange = useCanChangeVault();
	const months = useCurrentVault()?.historyMonths ?? null;
	const latest = useLatestRef<TrashState>({ ...app, mayChange, months });
	const question = useCallback(
		(paths: string[]) => questionBefore(paths, latest.current),
		[latest],
	);
	const keep = useCallback(
		async (paths: string[]) => {
			const deletion = await keepBefore(paths, latest.current);
			if (!deletion) return null;
			return () => {
				deletedNotesChanged();
				return deletedToast(deletion, latest);
			};
		},
		[latest],
	);
	const trash = useMemo(() => ({ question, keep }), [question, keep]);
	return hasRemoteVault() ? trash : undefined;
}
