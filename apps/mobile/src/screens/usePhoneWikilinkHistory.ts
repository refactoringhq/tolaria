import { useCallback, useState } from "react";
import { mobileNoteIdForWikilinkTarget } from "../workspace/mobileWikilinks";
import type { MobileNote } from "../workspace/mobileWorkspaceModel";
import type { PhoneWorkspaceController } from "./phoneWorkspaceScreenSupport";
import type { PhoneWorkspaceState } from "./phoneWorkspaceTransitions";

export type PhoneEditorBack = {
	alwaysVisible: boolean;
	back: () => void;
	historyLength: number;
	navigate: (target: string) => void;
};

type PhoneWikilinkHistoryProps = {
	alwaysVisible: boolean;
	controller: Pick<PhoneWorkspaceController, "onSelectNote" | "selectedNote">;
	phoneState: PhoneWorkspaceState;
	suggestionNotes: MobileNote[];
};

function wikilinkTargetNoteId(
	notes: MobileNote[],
	sourceId: string | undefined,
	target: string,
) {
	const noteId = mobileNoteIdForWikilinkTarget(notes, target);
	return noteId === sourceId ? null : noteId;
}

// With an always-available back control, reaching the note list ends the wikilink trail.
function wikilinkTrailEnded(
	alwaysVisible: boolean,
	phoneState: PhoneWorkspaceState,
) {
	return alwaysVisible && phoneState === "list";
}

export function usePhoneWikilinkHistory({
	alwaysVisible,
	controller,
	phoneState,
	suggestionNotes,
}: PhoneWikilinkHistoryProps): PhoneEditorBack {
	const [history, setHistory] = useState<string[]>([]);
	if (history.length > 0 && wikilinkTrailEnded(alwaysVisible, phoneState))
		setHistory([]);
	const navigate = useCallback(
		(target: string) => {
			const sourceId = controller.selectedNote?.id;
			const noteId = wikilinkTargetNoteId(suggestionNotes, sourceId, target);
			if (!noteId || !sourceId) return;
			setHistory((current) => [...current, sourceId]);
			controller.onSelectNote(noteId);
		},
		[controller, suggestionNotes],
	);
	const back = useCallback(() => {
		const previousNoteId = history.at(-1);
		if (!previousNoteId) return;
		setHistory((current) => current.slice(0, -1));
		controller.onSelectNote(previousNoteId);
	}, [controller, history]);
	return { alwaysVisible, back, historyLength: history.length, navigate };
}

export function phoneEditorBackAction(
	editorBack: PhoneEditorBack,
	openList: () => void,
): (() => void) | undefined {
	if (editorBack.historyLength > 0) return editorBack.back;
	return editorBack.alwaysVisible ? openList : undefined;
}
