import type { PulseCommit } from "../types";

export function scopePulseCommits(
	commits: PulseCommit[],
	scopedNotePaths: string[] | undefined,
	vaultPath: string,
): PulseCommit[] {
	if (!scopedNotePaths) return commits;
	const root = vaultPath.replace(/\\/g, "/").replace(/\/+$/g, "");
	const paths = new Set(scopedNotePaths.map((path) => {
		const normalized = path.replace(/\\/g, "/");
		return normalized.startsWith(`${root}/`) ? normalized.slice(root.length + 1) : normalized;
	}));
	return commits.flatMap((commit) => {
		const files = commit.files.filter((file) => paths.has(file.path.replace(/\\/g, "/")));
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
