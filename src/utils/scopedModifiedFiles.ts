import type { ModifiedFile, VaultEntry } from "../types";

function normalizePath(path: string): string {
	return path.replace(/\\/g, "/").replace(/\/+$/g, "");
}

export function filterModifiedFilesToEntries(
	files: ModifiedFile[],
	entries: VaultEntry[],
	fallbackVaultPath: string,
	shouldScope = true,
): ModifiedFile[] {
	if (!shouldScope) return files;
	const entryPaths = new Set(entries.map((entry) => normalizePath(entry.path)));
	return files.filter((file) => {
		const vaultPath = normalizePath(file.vaultPath ?? fallbackVaultPath);
		const relativePath = normalizePath(file.relativePath).replace(/^\/+/, "");
		const absoluteFromRelative = `${vaultPath}/${relativePath}`;
		return entryPaths.has(normalizePath(file.path)) || entryPaths.has(absoluteFromRelative);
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
