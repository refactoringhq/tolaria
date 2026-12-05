import type { ModifiedFile, VaultEntry } from "../types";
import { joinVaultPath } from "./notePathIdentity";
import { vaultPathComparisonKey } from "./vaultPathContainment";

export function filterModifiedFilesToEntries(
	files: ModifiedFile[],
	entries: VaultEntry[],
	fallbackVaultPath: string,
	shouldScope = true,
): ModifiedFile[] {
	if (!shouldScope) return files;
	const entryPaths = new Set(entries.map((entry) => vaultPathComparisonKey(entry.path)));
	return files.filter((file) => {
		const absoluteFromRelative = joinVaultPath(file.vaultPath ?? fallbackVaultPath, file.relativePath);
		return [file.path, absoluteFromRelative].some((path) => entryPaths.has(vaultPathComparisonKey(path)));
	});
}

interface VisibleModifiedFileCountOptions {
	files: ModifiedFile[];
	entries: VaultEntry[];
	fallbackVaultPath: string;
	enabled: boolean;
	shouldScope: boolean;
}

export function countVisibleModifiedFiles(options: VisibleModifiedFileCountOptions): number {
	if (!options.enabled) return 0;
	return filterModifiedFilesToEntries(
		options.files,
		options.entries,
		options.fallbackVaultPath,
		options.shouldScope,
	).length;
}
