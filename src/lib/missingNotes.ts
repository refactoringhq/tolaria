import { RemoteError } from "../../packages/collab-client/src/remoteHttp";
import { errorMessage } from "../utils/vaultErrors";
import { getSharedNotesReader } from "./sharing/sharedNotesReader";
import type { ToastMessage } from "./toastContent";

/**
 * Whether a note couldn't be read because its file isn't there. A single shared note that the
 * server doesn't find may have a new name by now, which asking again finds out (TOL-658).
 */
export function isMissingNoteError(error: unknown): boolean {
	if (error instanceof RemoteError)
		return error.status === 404 && getSharedNotesReader() === null;
	return /does not exist|not found|enoent/i.test(errorMessage(error));
}

/** Stays long enough to be read: nothing else on the screen says why the note isn't open. */
export function missingNoteMessage(label: string): ToastMessage {
	return {
		text: `"${label}" could not be opened because its file is missing or moved.`,
	};
}
