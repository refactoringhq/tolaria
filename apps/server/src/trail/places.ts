import type { VaultPath } from "../paths.ts";

/** A note, named by its path in one commit. */
export interface NoteMark {
	readonly path: VaultPath;
	readonly commit: string;
	/** A later commit in which the note is known to be gone, so the search starts there. */
	readonly goneBy?: string;
}

/** The last version of a note that is gone: the commit that still had it, and its content. */
interface LastVersion {
	readonly commit: string;
	readonly blob: string;
}

/** Where a note is, or where it last was when it is `gone`. */
export interface NotePlace {
	readonly path: VaultPath;
	readonly gone: LastVersion | null;
}

/** Where a note is in one commit. */
export interface KnownPlace {
	readonly commit: string;
	readonly place: NotePlace;
}

/** Whether a note is at a path, and not gone from there. */
export function isAt(place: NotePlace, path: string): boolean {
	return place.gone === null && place.path === path;
}

/** The note as it last was in a place. */
export function lastMark({ commit, place }: KnownPlace): NoteMark {
	return { path: place.path, commit: place.gone?.commit ?? commit };
}
