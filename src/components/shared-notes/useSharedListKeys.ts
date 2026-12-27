import type { KeyboardEvent } from "react";
import { isToggleSearchShortcut } from "../../hooks/noteListKeyboardUtils";
import type { useNoteListSearchState } from "../note-list/useNoteListSearchState";

type SearchState = ReturnType<typeof useNoteListSearchState>;

const STEPS: ReadonlyMap<string, number> = new Map([
	["ArrowDown", 1],
	["ArrowUp", -1],
]);

/** The arrow keys go from row to row; Enter opens the one that has the focus. */
function focusNextRow(event: KeyboardEvent<HTMLElement>): void {
	const step = STEPS.get(event.key);
	if (!step) return;
	event.preventDefault();
	const rows =
		event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]');
	const focused = Array.from<Element | null>(rows).indexOf(
		document.activeElement,
	);
	const next = Math.min(rows.length - 1, Math.max(0, focused + step));
	rows.item(next)?.focus();
}

/** The keys of "Shared with me": the same as the note list's, for its rows and for its search. */
export function useSharedListKeys({ toggleSearch, closeSearch }: SearchState) {
	const toggles = (event: KeyboardEvent): boolean => {
		if (!isToggleSearchShortcut(event)) return false;
		event.preventDefault();
		toggleSearch();
		return true;
	};
	return {
		onListKeyDown: (event: KeyboardEvent<HTMLElement>) => {
			if (!toggles(event)) focusNextRow(event);
		},
		onSearchKeyDown: (event: KeyboardEvent<HTMLElement>) => {
			if (!toggles(event) && event.key === "Escape") closeSearch();
		},
	};
}
