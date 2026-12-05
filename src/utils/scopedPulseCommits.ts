import type { PulseCommit } from "../types";
import { normalizeNotePathSeparators } from "./notePathIdentity";
import { vaultRelativePathInsideRoot } from "./vaultPathContainment";

export function scopePulseCommits(
	commits: PulseCommit[],
	scopedNotePaths: string[] | undefined,
	vaultPath: string,
): PulseCommit[] {
	if (!scopedNotePaths) return commits;
	const paths = new Set(scopedNotePaths.map((path) =>
		vaultRelativePathInsideRoot(path, vaultPath) ?? normalizeNotePathSeparators(path)));
	return commits.flatMap((commit) => {
		const files = commit.files.filter((file) => paths.has(normalizeNotePathSeparators(file.path)));
		if (files.length === 0) return [];
		return [{
			...commit,
			files,
			added: files.filter((file) => file.status === "added").length,
			modified: files.filter((file) => file.status === "modified").length,
			deleted: files.filter((file) => file.status === "deleted").length,
		}];
	});
}
