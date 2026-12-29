import { lastVersionOf } from "../../../packages/collab-client/src/remoteNoteLifecycle";
import type { VaultEntry } from "../../types";
import { lastEditOf } from "../liveNoteEdits";
import { noteHistoryClient } from "../noteHistory/noteHistoryClient";
import { isWebDisconnected } from "../offline/offlineMode";
import { createRemoteNote, entryAtStoredPath } from "../remoteNotes";
import { createVaultBackend } from "../vaultBackend";
import { restoreDeletedNote } from "./restoreDeletedNote";

/** A note with the text it had when it was deleted, so that it can be brought back (TOL-642). */
export interface KeptNote {
	entry: VaultEntry;
	content: string;
}

/** A note that is back, where it is stored now: in a copy when something else took its place. */
export interface ReturnedNote extends KeptNote {
	oldPath: string;
}

/** The server writes what is typed into an open note a few seconds after the last word. */
const WRITTEN_WITHIN_MS = 8000;
const ASK_AGAIN_MS = 500;

function pause(ms: number): Promise<void> {
	return new Promise((resolve) => {
		setTimeout(resolve, ms);
	});
}

/** The note's text with the last words typed on this page, which its file may not have yet. */
async function textOf(path: string): Promise<string> {
	const { files } = createVaultBackend("");
	const edit = lastEditOf(path);
	const writtenBy = edit ? edit.at + WRITTEN_WITHIN_MS : 0;
	let file = await files.read(path);
	while (Date.now() < writtenBy && file.revision === edit?.revision) {
		await pause(ASK_AGAIN_MS);
		file = await files.read(path);
	}
	return file.content;
}

async function keepNote(entry: VaultEntry): Promise<KeptNote> {
	return { entry, content: await textOf(entry.path) };
}

/** Reads the notes that are about to be deleted. Null when one can't be read. */
export async function keepNotes(
	entries: readonly VaultEntry[],
): Promise<KeptNote[] | null> {
	return Promise.all(entries.map(keepNote)).catch(() => null);
}

/**
 * Restored from its last version, the note is the one that was deleted: whoever it was shared with
 * can open it again (TOL-658). The same words in a new note may be another note, when they are few.
 */
async function isRestored(path: string): Promise<boolean> {
	const history = isWebDisconnected() ? null : noteHistoryClient();
	const checkpoint = lastVersionOf(path);
	if (!history || !checkpoint) return false;
	return restoreDeletedNote(history, { path, checkpoint }).then(
		(result) => result === "restored",
		() => false,
	);
}

async function bringBack({ entry, content }: KeptNote): Promise<ReturnedNote> {
	const storedPath = (await isRestored(entry.path))
		? entry.path
		: await createRemoteNote({ path: entry.path, content });
	return {
		entry: entryAtStoredPath(entry, storedPath),
		content,
		oldPath: entry.path,
	};
}

/** Writes deleted notes to where they were. Resolves with those that are back. */
export async function bringBackNotes(
	notes: readonly KeptNote[],
): Promise<ReturnedNote[]> {
	const returned: ReturnedNote[] = [];
	for (const note of notes) {
		const back = await bringBack(note).catch(() => null);
		if (back) returned.push(back);
	}
	return returned;
}
