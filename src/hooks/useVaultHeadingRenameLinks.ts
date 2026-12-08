import { useMemo } from "react";
import type { VaultEntry } from "../types";
import {
	type HeadingRenameVault,
	outgoingLinksPatch,
	useHeadingRenameLinkUpdates,
} from "./headingRenameLinks";
import { loadNoteContent } from "./useNoteRename";
import { persistContent } from "./useSaveNote";
import { cacheNoteContent } from "./useTabManagement";

interface VaultHeadingRenameLinksOptions {
	entries: VaultEntry[];
	updateEntry: (path: string, patch: Partial<VaultEntry>) => void;
	updateTabContent: (path: string, content: string) => void;
}

async function writeLinkingNote(path: string, content: string) {
	await persistContent(path, content);
	cacheNoteContent(path, content);
}

/** Rewrite links in the vault when a heading of a note is renamed. */
export function useVaultHeadingRenameLinks({
	entries,
	updateEntry,
	updateTabContent,
}: VaultHeadingRenameLinksOptions) {
	const vault = useMemo<HeadingRenameVault>(
		() => ({
			entries,
			readNote: (path) => loadNoteContent({ path }),
			writeNote: writeLinkingNote,
			onNoteRewritten: (entry, content) => {
				updateTabContent(entry.path, content);
				updateEntry(entry.path, outgoingLinksPatch(content));
			},
		}),
		[entries, updateEntry, updateTabContent],
	);
	useHeadingRenameLinkUpdates(vault);
}
