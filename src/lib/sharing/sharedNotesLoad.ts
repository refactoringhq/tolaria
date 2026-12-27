/**
 * Whether the notes someone shared could all be asked for. A note that is gone
 * is left out of their list without a word, so an empty list can mean two
 * things: the note isn't there anymore, or it couldn't be loaded just now
 * (TOL-637).
 */

let failed = false;
const listeners = new Set<() => void>();

export function sharedNotesFailed(): boolean {
	return failed;
}

export function reportSharedNotesLoad(result: "loaded" | "failed"): void {
	const next = result === "failed";
	if (next === failed) return;
	failed = next;
	for (const listener of listeners) listener();
}

export function subscribeSharedNotesLoad(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export function resetSharedNotesLoadForTests(): void {
	failed = false;
	listeners.clear();
}
