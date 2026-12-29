import { useEffect, useMemo, useRef } from "react";
import { takeOwnDeletions } from "../../hooks/ownDeletions";
import type { SidebarSelection, VaultEntry } from "../../types";

interface DeletionFocusOptions {
	entries: VaultEntry[];
	visible: VaultEntry[];
	selection: SidebarSelection;
	loading: boolean;
	openNote: (entry: VaultEntry) => void;
	focusList: () => void;
}

interface ListSnapshot {
	visible: VaultEntry[];
	selection: SidebarSelection;
}

interface Removal extends DeletionFocusOptions {
	available: Set<string>;
	/** By the person themselves; whatever else disappears opens nothing (TOL-671). */
	deleted: Set<string>;
}

function replacementAfterRemoval(
	previous: ListSnapshot,
	options: Removal,
): VaultEntry | undefined {
	if (options.loading || previous.selection !== options.selection) return;
	const removedIndex = previous.visible.findIndex((entry) =>
		options.deleted.has(entry.path),
	);
	if (removedIndex < 0) return;

	const visible = new Map(options.visible.map((entry) => [entry.path, entry]));
	const candidates = [
		...previous.visible.slice(removedIndex + 1),
		...previous.visible.slice(0, removedIndex).reverse(),
	];
	const replacement = candidates.find(
		(entry) => visible.has(entry.path) && options.available.has(entry.path),
	);
	return replacement ? visible.get(replacement.path) : undefined;
}

export function useNoteListDeletionFocus({
	entries,
	visible,
	selection,
	loading,
	openNote,
	focusList,
}: DeletionFocusOptions): void {
	const previous = useRef<ListSnapshot | null>(null);
	const focusFrame = useRef<number | null>(null);
	const available = useMemo(
		() => new Set(entries.map((entry) => entry.path)),
		[entries],
	);

	useEffect(
		() => () => {
			if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
		},
		[],
	);

	useEffect(() => {
		const deleted = takeOwnDeletions(available);
		const replacement = previous.current
			? replacementAfterRemoval(previous.current, {
					entries,
					visible,
					selection,
					loading,
					openNote,
					focusList,
					available,
					deleted,
				})
			: undefined;
		previous.current = { visible, selection };
		if (!replacement) return;

		openNote(replacement);
		if (focusFrame.current !== null) cancelAnimationFrame(focusFrame.current);
		focusFrame.current = requestAnimationFrame(focusList);
	}, [entries, visible, selection, loading, openNote, focusList, available]);
}
