import type { RemoteNoteHistory } from "../../../packages/collab-client/src/remoteHistory";
import type { DeletedNote } from "../../../packages/protocol/src/index";

/** From when on deleted notes are shown: so many months back, or null for all of them. */
export function deletedSince(months: number | null, now: Date): Date | null {
	if (months === null) return null;
	const since = new Date(now);
	since.setUTCMonth(since.getUTCMonth() - months);
	return since;
}

/** `taken`: something else is at the note's path by now, and nothing was changed. */
export type RestoreResult = "restored" | "taken";

/**
 * Brings a deleted note back with its folder. The server would write over whatever is at its
 * path by now, so it is asked first whether the note is still among the deleted ones: it lists
 * only those whose path is free.
 */
export async function restoreDeletedNote(
	client: Pick<RemoteNoteHistory, "deleted" | "restore">,
	{ path, checkpoint, deletedAt }: DeletedNote,
): Promise<RestoreResult> {
	const aMomentBefore = new Date(Date.parse(deletedAt) - 1000);
	const deleted = await client.deleted(aMomentBefore);
	if (!deleted.some((note) => note.path === path)) return "taken";
	await client.restore(path, checkpoint);
	return "restored";
}
