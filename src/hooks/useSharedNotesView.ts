import { useCallback, useSyncExternalStore } from "react";
import {
	isSharedListOpen,
	setSharedListOpen,
	subscribeSharedList,
} from "../lib/sharing/sharedList";
import {
	getSharedNotesReader,
	type SharedNotesReader,
	subscribeSharedNotesReader,
} from "../lib/sharing/sharedNotesReader";
import { isWebBuild } from "../utils/webBuild";
import { usePhoneLayout } from "./usePhoneLayout";
import type { ViewMode } from "./useViewMode";

/** Who reads someone's shared notes on this page; null for a whole vault. */
export function useSharedNotesReader(): SharedNotesReader | null {
	return useSyncExternalStore(subscribeSharedNotesReader, getSharedNotesReader);
}

/** Whether a guest has "Shared with me" open beside the note. */
export function useSharedListOpen(): boolean {
	return useSyncExternalStore(subscribeSharedList, isSharedListOpen);
}

interface SharedNotesView {
	noteListVisible: boolean;
	setViewMode: (mode: ViewMode) => void;
	sidebarVisible: false;
	viewMode: ViewMode;
}

/**
 * The panes around someone's shared notes (TOL-637), in place of the vault's own view mode: no
 * sidebar, and the list of what was shared when a guest asks for it. A phone always has the list,
 * a step back from the note. Null for a whole vault.
 */
export function useSharedNotesView(): SharedNotesView | null {
	const reader = useSharedNotesReader();
	const open = useSharedListOpen();
	const phone = usePhoneLayout(isWebBuild());
	const setViewMode = useCallback(
		(mode: ViewMode) => {
			if (reader === "guest") setSharedListOpen(mode !== "editor-only");
		},
		[reader],
	);
	if (!reader) return null;
	const noteListVisible = reader === "guest" && (open || phone);
	return {
		noteListVisible,
		setViewMode,
		sidebarVisible: false,
		viewMode: noteListVisible ? "editor-list" : "editor-only",
	};
}
