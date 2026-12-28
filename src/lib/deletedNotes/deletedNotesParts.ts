import type { RemoteNoteHistory } from "../../../packages/collab-client/src/remoteHistory";
import type { DeletedNote } from "../../../packages/protocol/src/index";

/** The deleted notes that are here so far, newest first. The server hands them out in parts. */
export interface DeletedNotesSoFar {
	notes: readonly DeletedNote[];
	/** From when on they are listed; the same for every part. */
	since: Date | null;
	/** Where the next part begins; null once all of them are here. */
	next: string | null;
}

type DeletedNotesClient = Pick<RemoteNoteHistory, "deleted">;

/** From when on deleted notes are shown: so many months back, or null for all of them. */
export function deletedSince(months: number | null, now: Date): Date | null {
	if (months === null) return null;
	const since = new Date(now);
	since.setUTCMonth(since.getUTCMonth() - months);
	return since;
}

export async function firstDeletedNotes(
	client: DeletedNotesClient,
	since: Date | null,
): Promise<DeletedNotesSoFar> {
	const { notes, next } = await client.deleted({ since });
	return { notes, since, next };
}

/** The list with the part at `cursor`, which names a note again that was deleted before, too. */
export async function moreDeletedNotes(
	client: DeletedNotesClient,
	{ notes, since }: DeletedNotesSoFar,
	cursor: string,
): Promise<DeletedNotesSoFar> {
	const part = await client.deleted({ since, cursor });
	const known = new Set(notes.map(({ path }) => path));
	const added = part.notes.filter(({ path }) => !known.has(path));
	return { notes: [...notes, ...added], since, next: part.next };
}
