import { useCallback } from "react";
import type { SidebarSelection } from "../types";
import { phoneNoteStackControls } from "./phoneNoteStackStore";
import { useDeletedNotesOffered } from "./useDeletedNotes";
import type { ViewMode } from "./useViewMode";

interface NoteListPlace {
	noteListVisible: boolean;
	handleSetViewMode: (mode: ViewMode) => void;
	handleSetSelection: (selection: SidebarSelection) => void;
	uncoverNoteList: () => void;
}

/** Opens "Recently deleted" in the note list's place (TOL-642); undefined where notes don't come back. */
export function useDeletedNotesOpener({
	noteListVisible,
	handleSetViewMode,
	handleSetSelection,
	uncoverNoteList,
}: NoteListPlace): (() => void) | undefined {
	const offered = useDeletedNotesOffered();
	const open = useCallback(() => {
		if (!noteListVisible) handleSetViewMode("editor-list");
		handleSetSelection({ kind: "filter", filter: "deleted" });
		uncoverNoteList();
		phoneNoteStackControls().showList();
	}, [noteListVisible, handleSetViewMode, handleSetSelection, uncoverNoteList]);
	return offered ? open : undefined;
}
