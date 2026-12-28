import { useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { usePhoneNoteStackControls } from "../../hooks/phoneNoteStackStore";
import { useDeletedNotesOffered } from "../../hooks/useDeletedNotes";
import { useLatestRef } from "../../hooks/useLatestRef";
import {
	closeDeletedNote,
	showDeletedNote,
	useShownDeletedNote,
} from "../../lib/deletedNotes/deletedNotesStore";
import { type AppLocale, translate } from "../../lib/i18n";
import type { VaultEntry } from "../../types";
import {
	FloatingControlsSpacer,
	PlainListText,
	PlainNoteList,
} from "../note-list/PlainNoteList";
import { PlainNoteRow } from "../note-list/PlainNoteRow";
import { useNoteListSearchState } from "../note-list/useNoteListSearchState";
import { PhoneNavigationBar } from "../phone/PhoneNavigationBar";
import { type DeletedRows, useDeletedRows } from "./useDeletedRows";

interface DeletedNotesListProps {
	/** The vault's notes. Those about its types say how a type looks. */
	entries: readonly VaultEntry[];
	sidebarCollapsed: boolean;
	/** Called when the list may no longer be shown here, because the person's rights changed. */
	onLeave: () => void;
	locale: AppLocale;
}

function useLeaveOnceRefused(onLeave: () => void): void {
	const offered = useDeletedNotesOffered();
	const leave = useLatestRef(onLeave);
	useEffect(() => {
		if (!offered) leave.current();
	}, [offered, leave]);
}

function useTypeDocuments(
	entries: readonly VaultEntry[],
): ReadonlyMap<string, VaultEntry> {
	return useMemo(
		() =>
			new Map(
				entries
					.filter(({ isA }) => isA === "Type")
					.map((entry) => [entry.title.toLowerCase(), entry]),
			),
		[entries],
	);
}

function isSameDeletion(note: DeletedNote, other: DeletedNote | null): boolean {
	return note.path === other?.path && note.checkpoint === other.checkpoint;
}

/** Opens a deleted note in the editor's place, on a phone in the list's. */
function useDeletedNoteOpener(): (note: DeletedNote) => void {
	const { showPreview } = usePhoneNoteStackControls();
	return (note) => {
		showDeletedNote(note);
		showPreview();
	};
}

function NoRows({
	text,
	retry,
	locale,
}: Pick<DeletedRows, "text" | "retry"> & { locale: AppLocale }) {
	if (text === null) return null;
	return (
		<>
			<PlainListText>{text}</PlainListText>
			{retry && (
				<div className="flex justify-center">
					<Button type="button" variant="outline" size="sm" onClick={retry}>
						{translate(locale, "sharedNotes.tryAgain")}
					</Button>
				</div>
			)}
		</>
	);
}

/**
 * "Recently deleted" (TOL-642), in the note list's place: what was deleted from the vault, by
 * whom and when. The chosen note stands beside it with a button that brings it back.
 */
export function DeletedNotesList({
	entries,
	sidebarCollapsed,
	onLeave,
	locale,
}: DeletedNotesListProps) {
	const search = useNoteListSearchState();
	const { rows, text, retry } = useDeletedRows({ query: search.query, locale });
	const typeDocuments = useTypeDocuments(entries);
	const shown = useShownDeletedNote();
	const open = useDeletedNoteOpener();
	useEffect(() => closeDeletedNote, []);
	useLeaveOnceRefused(onLeave);
	return (
		<>
			<PhoneNavigationBar locale={locale} placement="list" />
			<PlainNoteList
				title={translate(locale, "deletedNotes.title")}
				search={search}
				locale={locale}
				testId="deleted-notes-list"
				sidebarCollapsed={sidebarCollapsed}
			>
				{rows.map(({ note, title, detail }, index) => (
					<PlainNoteRow
						key={note.path}
						title={title}
						detail={detail}
						type={note.type}
						typeDocument={typeDocuments.get(note.type?.toLowerCase() ?? "")}
						path={note.path}
						index={index}
						selected={isSameDeletion(note, shown)}
						onOpen={() => open(note)}
					/>
				))}
				<NoRows text={text} retry={retry} locale={locale} />
				<FloatingControlsSpacer />
			</PlainNoteList>
		</>
	);
}
