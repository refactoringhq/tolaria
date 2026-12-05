import type { FolderNode, VaultEntry } from "../types";
import { normalizeNotePathForIdentity, normalizeVaultRelativePath } from "./notePathIdentity";
import { vaultRelativePathInsideRoot } from "./vaultPathContainment";

export interface ScopedFolderNode extends FolderNode {
	noteCount: number;
}

function folderRelativePath(
	entry: VaultEntry,
	folder: FolderNode,
): string | null {
	const rootPath = folder.rootPath ?? entry.workspace?.path;
	if (rootPath) return vaultRelativePathInsideRoot(entry.path, rootPath);
	if (/^(?:\/|[a-z]:\/)/i.test(normalizeNotePathForIdentity(entry.path))) return null;
	return normalizeVaultRelativePath(entry.path);
}

function isEntryInsideFolder(entry: VaultEntry, folder: FolderNode): boolean {
	const folderPath = normalizeVaultRelativePath(folder.path);
	const relative = folderRelativePath(entry, folder);
	if (!relative) return false;
	if (!folderPath) return true;
	return relative.startsWith(`${folderPath}/`);
}

function scopedFolder(
	folder: FolderNode,
	entries: VaultEntry[],
): ScopedFolderNode | null {
	const children = folder.children
		.map((child) => scopedFolder(child, entries))
		.filter((child): child is ScopedFolderNode => child !== null);
	const noteCount = entries.filter(
		(entry) =>
			(entry.fileKind === undefined || entry.fileKind === "markdown") &&
			isEntryInsideFolder(entry, folder),
	).length;
	if (noteCount === 0 && children.length === 0) return null;
	return { ...folder, noteCount, children };
}

export function scopeFoldersToEntries(
	folders: FolderNode[],
	entries: VaultEntry[],
): ScopedFolderNode[] {
	return folders
		.map((folder) => scopedFolder(folder, entries))
		.filter((folder): folder is ScopedFolderNode => folder !== null);
}

export function foldersForSidebar(
	folders: FolderNode[],
	entries: VaultEntry[],
	shouldScope: boolean,
): FolderNode[] {
	return shouldScope ? scopeFoldersToEntries(folders, entries) : folders;
}
