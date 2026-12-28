import { useCallback, useEffect, useRef } from "react";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { useCurrentVault } from "../../hooks/useCurrentVault";
import { useDeletionPeople } from "../../hooks/useDeletedNotes";
import type { Loaded } from "../../hooks/useLoaded";
import { trackDeletedNotesOpened } from "../../lib/deletedNotes/deletedNotesAnalytics";
import { useDeletedNotesChanges } from "../../lib/deletedNotes/deletedNotesStore";
import {
	type DeletionPeople,
	deletionText,
	noDeletedNotesText,
} from "../../lib/deletedNotes/deletedNotesText";
import { deletedSince } from "../../lib/deletedNotes/restoreDeletedNote";
import { type AppLocale, translate } from "../../lib/i18n";
import type { RemoteNoteHistory } from "../../lib/noteHistory/noteHistoryClient";
import { matchingRows } from "../note-list/matchingRows";
import { useServerAnswer } from "./useServerAnswer";

export interface DeletedRow {
	note: DeletedNote;
	title: string;
	/** Who deleted it, and when. */
	detail: string;
}

export interface DeletedRows {
	rows: DeletedRow[];
	/** What the list says in place of rows; null while the server still answers. */
	text: string | null;
	/** Null unless the notes couldn't be loaded. */
	retry: (() => void) | null;
}

function rowsOf(
	notes: readonly DeletedNote[],
	people: DeletionPeople,
	locale: AppLocale,
): DeletedRow[] {
	const when = { now: new Date(), locale };
	return notes.map((note) => ({
		note,
		title: note.title,
		detail: deletionText(note, people, when),
	}));
}

/** Counts once that the list was opened, with what it held then. */
function useOpenedEvent(loaded: Loaded<DeletedNote[]>): void {
	const counted = useRef(false);
	useEffect(() => {
		if (counted.current || loaded.status !== "ready") return;
		counted.current = true;
		trackDeletedNotesOpened({ count: loaded.value.length });
	}, [loaded]);
}

/** The vault's deleted notes, as far back as its plan goes, and the ones a search leaves. */
export function useDeletedRows({
	query,
	locale,
}: {
	query: string;
	locale: AppLocale;
}): DeletedRows {
	const months = useCurrentVault()?.historyMonths ?? null;
	const people = useDeletionPeople();
	const ask = useCallback(
		(client: RemoteNoteHistory) =>
			client.deleted(deletedSince(months, new Date())),
		[months],
	);
	const { loaded, retry } = useServerAnswer(ask, useDeletedNotesChanges());
	useOpenedEvent(loaded);

	if (loaded.status === "loading") return { rows: [], text: null, retry: null };
	if (loaded.status === "failed")
		return {
			rows: [],
			text: translate(locale, "deletedNotes.loadFailed"),
			retry,
		};
	const all = rowsOf(loaded.value, people, locale);
	const rows = matchingRows(all, query);
	const none =
		all.length > 0
			? translate(locale, "noteList.empty.noMatching")
			: noDeletedNotesText(months, locale);
	return { rows, text: rows.length > 0 ? null : none, retry: null };
}
