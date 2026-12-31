import type { RemoteNoteHistory } from "../../../packages/collab-client/src/remoteHistory";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import type { DeletedNote } from "../../../packages/protocol/src/index";

/** `taken`: something else is at the note's path by now, and nothing was changed. */
export type RestoreResult = "restored" | "taken";

function isPlaceTaken(problem: unknown): boolean {
	return problem instanceof RemoteError && problem.status === 409;
}

/** Brings a deleted note back with its folder. The server refuses to replace a newer note. */
export async function restoreDeletedNote(
	client: Pick<RemoteNoteHistory, "restore">,
	{ path, checkpoint }: Pick<DeletedNote, "path" | "checkpoint">,
): Promise<RestoreResult> {
	try {
		await client.restore(path, checkpoint, { ifAbsent: true });
		return "restored";
	} catch (error) {
		if (isPlaceTaken(error)) return "taken";
		throw error;
	}
}
