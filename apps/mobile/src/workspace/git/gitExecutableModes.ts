import git, { type FsClient } from "isomorphic-git";
import type { GitVaultContext } from "./gitVault";

// Mobile file stats cannot carry the executable bit: every file stats as
// 0o100644. Like core.fileMode=false, keep the mode Git already tracks.
const executableMode = 0o100755;

type Promises = Extract<FsClient, { promises: unknown }>["promises"];
type Stat = (path: string, ...rest: unknown[]) => Promise<StatLike>;
type StatLike = { mode: number; isFile(): boolean };

export function isExecutableMode(mode: number | undefined) {
	return mode === executableMode;
}

/** Equal unless they differ by more than the executable bit. */
export function sameTrackedFileMode(worktree: number, tracked: number) {
	return (
		worktree === tracked || (worktree === 0o100644 && isExecutableMode(tracked))
	);
}

/** Context whose stats report tracked executable files as executable, so `git.add` keeps their mode. */
export function withExecutableModes(
	context: GitVaultContext,
	filepaths: ReadonlySet<string>,
): GitVaultContext {
	if (!filepaths.size || !("promises" in context.fs)) return context;
	const { promises } = context.fs;
	const executable = new Set(
		[...filepaths].map((filepath) => `${context.dir}/${filepath}`),
	);
	const keepMode =
		(stat: Stat): Stat =>
		async (path, ...rest) => {
			const stats = await stat.call(promises, path, ...rest);
			if (!executable.has(path) || !stats.isFile()) return stats;
			// Keep the prototype: Node stats expose isFile() and friends there.
			return Object.assign(Object.create(Object.getPrototypeOf(stats)), stats, {
				mode: executableMode,
			});
		};
	return {
		...context,
		fs: {
			...context.fs,
			promises: {
				...promises,
				stat: keepMode(promises.stat as Stat) as Promises["stat"],
				lstat: keepMode(promises.lstat as Stat) as Promises["lstat"],
			},
		},
	};
}

/** Every path HEAD or the index tracks as executable; one extra walk, for the whole-tree fallback only. */
export async function trackedExecutablePaths(context: GitVaultContext) {
	const paths = new Set<string>();
	const head = await git
		.resolveRef({ ...context, ref: "HEAD" })
		.then(() => [git.TREE({ ref: "HEAD" })])
		.catch(() => []);
	await git.walk({
		...context,
		trees: [...head, git.STAGE()],
		map: async (filepath, entries) => {
			for (const entry of entries)
				if (isExecutableMode(await entry?.mode())) paths.add(filepath);
			return true;
		},
	});
	return paths;
}
