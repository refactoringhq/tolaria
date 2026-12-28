import type { DeletedNote } from "../../../packages/protocol/src/index";
import { trackEvent } from "../telemetry";

/** Product analytics of deleted notes (TOL-642). No titles, paths or names. */

const DAY_MS = 86_400_000;

export function trackDeletionUndone(undone: { count: number }): void {
	trackEvent("note_delete_undone", undone);
}

/** "Recently deleted" is on screen. Only the list's first part is counted, 100 notes at most. */
export function trackDeletedNotesOpened(shown: { count: number }): void {
	trackEvent("deleted_notes_opened", shown);
}

/** How many whole days after its deletion a note came back. */
export function trackDeletedNoteRestored(
	{ deletedAt }: DeletedNote,
	now: Date,
): void {
	const age = now.getTime() - Date.parse(deletedAt);
	trackEvent("deleted_note_restored", {
		age_days: Math.max(0, Math.floor(age / DAY_MS)),
	});
}
