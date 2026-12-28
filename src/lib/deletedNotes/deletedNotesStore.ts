import { useSyncExternalStore } from "react";
import type { DeletedNote } from "../../../packages/protocol/src/index";

/**
 * "Recently deleted" (TOL-642): the note chosen there, which stands in the editor's place, and
 * how often deleted notes changed on this page, so the list knows when to read them again.
 */
let shown: DeletedNote | null = null;
let changes = 0;
const listeners = new Set<() => void>();

function notify(): void {
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function show(note: DeletedNote | null): void {
	if (shown === note) return;
	shown = note;
	notify();
}

export function showDeletedNote(note: DeletedNote): void {
	show(note);
}

/** The editor takes its place again. */
export function closeDeletedNote(): void {
	show(null);
}

/** Read outside of React too: a command about the open note isn't about a note standing before it. */
export function shownDeletedNote(): DeletedNote | null {
	return shown;
}

export function useShownDeletedNote(): DeletedNote | null {
	return useSyncExternalStore(subscribe, shownDeletedNote);
}

/** A note was deleted or came back. */
export function deletedNotesChanged(): void {
	changes += 1;
	notify();
}

function changeCount(): number {
	return changes;
}

export function useDeletedNotesChanges(): number {
	return useSyncExternalStore(subscribe, changeCount);
}
