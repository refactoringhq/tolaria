import type { VaultEntry } from "../types";

// Module-level context so the WikiLink renderer (defined outside React) can resolve links.
export const _wikilinkEntriesRef: { current: VaultEntry[] } = { current: [] };

/** Path of the note shown in the editor, for same-note heading links (`[[#Heading]]`). */
export const _wikilinkSourcePathRef: { current: string | null } = {
	current: null,
};
