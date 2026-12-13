import { useMemo } from "react";
import { createVaultBackend } from "../lib/vaultBackend";
import type { VaultEntry } from "../types";
import { workspacePathForEntry } from "../utils/workspaces";
import {
	type HeadingRenameVault,
	outgoingLinksPatch,
	useHeadingRenameLinkUpdates,
} from "./headingRenameLinks";
import { persistContent } from "./useSaveNote";
import { cacheNoteContent } from "./useTabManagement";

interface VaultHeadingRenameLinksOptions {
	activePath: string | null;
	entries: VaultEntry[];
	flushBeforeNoteMutation?: (path: string) => Promise<void>;
	onInternalVaultWrite?: (path: string) => void;
	updateEntry: (path: string, patch: Partial<VaultEntry>) => void;
	updateTabContent: (path: string, content: string) => void;
}

/** Read a linking note through the backend of the workspace it lives in. */
export async function readLinkingNote(entry: VaultEntry): Promise<string> {
	const backend = createVaultBackend(workspacePathForEntry(entry));
	return (await backend.files.read(entry.path)).content;
}

/** Rewrite links in the vault when a heading of a note is renamed. */
export function useVaultHeadingRenameLinks({
	activePath,
	entries,
	flushBeforeNoteMutation,
	onInternalVaultWrite,
	updateEntry,
	updateTabContent,
}: VaultHeadingRenameLinksOptions) {
	const vault = useMemo<HeadingRenameVault>(
		() => ({
			entries,
			prepareNote: async (entry) => {
				await flushBeforeNoteMutation?.(entry.path);
			},
			readNote: readLinkingNote,
			writeNote: async (entry, content) => {
				onInternalVaultWrite?.(entry.path);
				await persistContent(entry.path, content);
				cacheNoteContent(entry.path, content, entry);
			},
			onNoteRewritten: (entry, content) => {
				updateTabContent(entry.path, content);
				updateEntry(entry.path, outgoingLinksPatch(content));
			},
		}),
		[
			entries,
			flushBeforeNoteMutation,
			onInternalVaultWrite,
			updateEntry,
			updateTabContent,
		],
	);
	useHeadingRenameLinkUpdates(vault, activePath);
}
