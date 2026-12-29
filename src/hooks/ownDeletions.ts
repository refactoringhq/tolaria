import { isNotePageHidden } from "./phoneNoteStackStore";

/**
 * What the person at this window is deleting (TOL-671). To the note list a note disappears in the
 * same way when somebody else deletes it, when its folder goes, or when a pull, an agent or
 * another app removes it. Only the person's own deletion leads on to the next note (TOL-102).
 */
const deleting = new Set<string>();

/** Before the notes leave the list. On a phone the next one would cover the list or the sidebar. */
export function rememberOwnDeletion(paths: string[]): void {
	if (isNotePageHidden()) return;
	for (const path of paths) deleting.add(path);
}

/** Those that aren't `available` any more. Each is taken once, whether the list showed it or not. */
export function takeOwnDeletions(available: ReadonlySet<string>): Set<string> {
	const gone = [...deleting].filter((path) => !available.has(path));
	for (const path of gone) deleting.delete(path);
	return new Set(gone);
}
