export interface OfflineBindingState {
	/** Nothing reaches the server: no network, or no session. */
	offline: boolean;
	/** The note has an offline edit the server has not received yet. */
	pending: boolean;
}

/**
 * The live document to open while offline (TOL-198, TOL-422): none, unless the note is
 * already bound. Opening a document needs the server. A bound note keeps its document and
 * stays editable: the provider sends its edits on reconnect. Any other note is edited
 * locally into the offline outbox, and stays local until the outbox has sent its edit, so a
 * document opened from the server's older file never races it.
 */
export function offlineCollabPath(
	path: string | null,
	boundPath: string | null,
	{ offline, pending }: OfflineBindingState,
): string | null {
	if (path === boundPath) return path;
	return offline || pending ? null : path;
}
