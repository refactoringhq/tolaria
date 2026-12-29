import { type RefObject, useEffect } from "react";
import {
	type SharedMoves,
	subscribeSharedMoves,
} from "../lib/sharing/sharedMoves";
import { refreshSharing } from "../lib/sharing/sharingStore";
import { requestVaultEntriesReload } from "../lib/vaultEntriesStale";
import type { VaultEntry } from "../types";
import { clearNoteContentCache } from "./noteContentCache";
import { buildFilenameRenamedEntry } from "./noteRenameEntries";
import { useLatestRef } from "./useLatestRef";

interface OpenNote {
	tabs: readonly { entry: VaultEntry }[];
	activeTabPathRef: RefObject<string | null>;
	closeAllTabs: () => void;
	handleSelectNote: (entry: VaultEntry) => Promise<void>;
}

/** The note as this page knows it: what it shows, or what it is still loading. */
function knownEntry(
	path: string,
	{ tabs }: OpenNote,
	entries: readonly VaultEntry[],
): VaultEntry | undefined {
	const known = [...tabs.map((tab) => tab.entry), ...entries];
	return known.find((entry) => entry.path === path);
}

/** Closed and opened anew at once: nothing on its way for the old path can come after it. */
function followOpenNote(
	moves: SharedMoves,
	note: OpenNote,
	entries: readonly VaultEntry[],
): void {
	const from = note.activeTabPathRef.current;
	const to = from === null ? undefined : moves.get(from);
	if (from === null || to === undefined) return;
	const entry = knownEntry(from, note, entries);
	note.closeAllTabs();
	if (entry && to)
		void note.handleSelectNote(buildFilenameRenamedEntry(entry, to));
}

/**
 * Someone with single notes keeps the one that is open when its owner renames or moves it
 * (TOL-658): the page goes on with it where it is now, and its list is made anew. When the note
 * is gone and another one has its name, it closes: nobody may take the other for it.
 */
export function useMovedNote(
	note: OpenNote,
	entries: readonly VaultEntry[],
): void {
	const latest = useLatestRef({ note, entries });
	useEffect(
		() =>
			subscribeSharedMoves((moves) => {
				// The texts are kept by path, and a path may belong to another note now.
				clearNoteContentCache();
				followOpenNote(moves, latest.current.note, latest.current.entries);
				requestVaultEntriesReload();
				void refreshSharing();
			}),
		[latest],
	);
}
