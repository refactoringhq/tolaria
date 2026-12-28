import { useEffect, useRef } from "react";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { useCurrentVault } from "../../hooks/useCurrentVault";
import { useDeletionPeople } from "../../hooks/useDeletedNotes";
import { trackDeletedNotesOpened } from "../../lib/deletedNotes/deletedNotesAnalytics";
import type { DeletedNotesSoFar } from "../../lib/deletedNotes/deletedNotesParts";
import {
	type DeletionPeople,
	deletionText,
	noDeletedNotesText,
} from "../../lib/deletedNotes/deletedNotesText";
import { type AppLocale, translate } from "../../lib/i18n";
import { matchingRows } from "../note-list/matchingRows";
import {
	type DeletedNotesParts,
	useDeletedNotesParts,
} from "./useDeletedNotesParts";

export interface DeletedRow {
	note: DeletedNote;
	title: string;
	/** Who deleted it, and when. */
	detail: string;
}

export interface DeletedRows extends Omit<DeletedNotesParts, "list"> {
	rows: DeletedRow[];
	/** What the list says in place of rows; null until all of it is known. */
	text: string | null;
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

/** Counts once that the list was opened, and with how many notes it began: one part at most. */
function useOpenedEvent(list: DeletedNotesSoFar | null): void {
	const counted = useRef(false);
	useEffect(() => {
		if (counted.current || !list) return;
		// A part without notes says nothing while others follow.
		if (list.notes.length === 0 && list.next) return;
		counted.current = true;
		trackDeletedNotesOpened({ count: list.notes.length });
	}, [list]);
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
	const { list, ...parts } = useDeletedNotesParts(months);
	useOpenedEvent(list);

	const all = rowsOf(list?.notes ?? [], people, locale);
	const rows = matchingRows(all, query);
	const none =
		all.length > 0
			? translate(locale, "noteList.empty.noMatching")
			: noDeletedNotesText(months, locale);
	const known = list !== null && list.next === null;
	return { ...parts, rows, text: known && rows.length === 0 ? none : null };
}
