/**
 * Heading lists of notes, for heading links (`[[Note#Heading]]`): whether the
 * heading exists and which headings autocomplete offers after `#`.
 */

import { useEffect, useSyncExternalStore } from "react";
import { createVaultBackend } from "../lib/vaultBackend";
import type { VaultEntry } from "../types";
import {
	extractMarkdownHeadings,
	type HeadingText,
} from "../utils/wikilinkHeadings";
import { workspacePathForEntry } from "../utils/workspaces";
import {
	getCachedNoteContentEntry,
	subscribeNoteContentResolved,
} from "./noteContentCache";

type NotePath = VaultEntry["path"];
type HeadingNote = Pick<VaultEntry, "path" | "workspace">;
type NoteHeadingListener = () => void;

const headingsByPath = new Map<NotePath, HeadingText[]>();
const loadsInFlight = new Map<NotePath, Promise<HeadingText[]>>();
const listeners = new Set<NoteHeadingListener>();
let version = 0;
let unsubscribeContent: (() => void) | null = null;

function emitHeadingChange() {
	version += 1;
	for (const listener of listeners) listener();
}

function ensureContentSubscription() {
	if (unsubscribeContent) return;
	unsubscribeContent = subscribeNoteContentResolved(({ path, content }) =>
		rememberNoteHeadings(path, content),
	);
}

/** Record the headings of a note from its Markdown. */
export function rememberNoteHeadings(path: NotePath, content: string) {
	headingsByPath.set(path, extractMarkdownHeadings(content));
	emitHeadingChange();
}

/** Headings of a note, when already known. */
export function knownNoteHeadings(path: NotePath): HeadingText[] | undefined {
	ensureContentSubscription();
	return headingsByPath.get(path);
}

async function readNoteMarkdown(note: HeadingNote): Promise<string> {
	const cached = getCachedNoteContentEntry(note.path)?.value;
	if (typeof cached === "string") return cached;
	return (
		await createVaultBackend(workspacePathForEntry(note)).files.read(note.path)
	).content;
}

function loadAndRememberHeadings(note: HeadingNote): Promise<HeadingText[]> {
	return readNoteMarkdown(note)
		.then((markdown) => {
			rememberNoteHeadings(note.path, markdown);
			return headingsByPath.get(note.path) ?? [];
		})
		.catch(
			// An unreadable note has no known headings; the next request reads it again.
			(): HeadingText[] => [],
		)
		.finally(() => {
			loadsInFlight.delete(note.path);
		});
}

/** Headings of a note, reading the note when they are not known yet. */
export function loadNoteHeadings(note: HeadingNote): Promise<HeadingText[]> {
	const known = knownNoteHeadings(note.path);
	if (known) return Promise.resolve(known);

	const inFlight = loadsInFlight.get(note.path);
	if (inFlight) return inFlight;
	const load = loadAndRememberHeadings(note);
	loadsInFlight.set(note.path, load);
	return load;
}

function subscribeHeadingChanges(listener: NoteHeadingListener) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function headingVersion() {
	return version;
}

/** Headings of a note for rendering; loads them in the background when unknown. */
export function useNoteHeadings(
	note: HeadingNote | null,
): HeadingText[] | undefined {
	useSyncExternalStore(subscribeHeadingChanges, headingVersion, headingVersion);
	useEffect(() => {
		if (!note || knownNoteHeadings(note.path)) return;
		void loadNoteHeadings(note);
	}, [note]);
	return note ? knownNoteHeadings(note.path) : undefined;
}

export function resetNoteHeadingIndexForTests() {
	headingsByPath.clear();
	loadsInFlight.clear();
	unsubscribeContent?.();
	unsubscribeContent = null;
}
