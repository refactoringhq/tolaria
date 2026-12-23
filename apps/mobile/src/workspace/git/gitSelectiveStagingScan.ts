import git, { type WalkerEntry } from "isomorphic-git";
import { isExecutableMode, sameTrackedFileMode } from "./gitExecutableModes";
import { type GitStatusEntry, walkGitStatus } from "./gitStatusWalk";
import type { GitVaultContext } from "./gitVault";

const smallBatchLimit = 16;
const scanConcurrency = 8;
type Scan = {
	context: GitVaultContext;
	files: string[];
	executable: Set<string>;
	fallback: boolean;
	clean: boolean;
	read: (filepath: string) => Promise<Uint8Array>;
};

export async function scanChangedPaths(context: GitVaultContext) {
	if (!("promises" in context.fs)) return null;
	return scanFilesystemPaths(context, context.fs.promises);
}

async function scanFilesystemPaths(
	context: GitVaultContext,
	fs: Extract<GitVaultContext["fs"], { promises: unknown }>["promises"],
) {
	if (await usesAutocrlf(context)) return null;
	const scan: Scan = {
		context,
		files: [],
		executable: new Set(),
		fallback: false,
		clean: true,
		read: async (filepath) => fs.readFile(`${context.dir}/${filepath}`),
	};
	await collectChangedPaths(context, scan);
	return scan.fallback ? null : scan;
}

async function usesAutocrlf(context: GitVaultContext) {
	const value = await git.getConfig({ ...context, path: "core.autocrlf" });
	return Boolean(value && value !== "false");
}

async function collectChangedPaths(context: GitVaultContext, scan: Scan) {
	await walkGitStatus(context, {
		refresh: hasReliableSubsecondCtime(context),
		concurrency: hasReliableSubsecondCtime(context) ? scanConcurrency : 1,
		stopIf: () => scan.fallback,
		visit: async (entry) => {
			await inspectEntry(scan, entry);
		},
	});
}

async function inspectEntry(scan: Scan, entry: GitStatusEntry) {
	const { worktree, stage, head } = entry;
	if (scan.fallback) return null;
	if (!worktree) {
		scan.clean = false;
		return null;
	}
	// Preserve library handling of a staged removal that still exists on disk.
	if (head && !stage) {
		scan.fallback = true;
		return null;
	}
	await inspectWorktree(scan, { ...entry, worktree });
}

async function inspectWorktree(
	scan: Scan,
	entry: GitStatusEntry & { worktree: WalkerEntry },
) {
	const { filepath, worktree, stage, head } = entry;
	if ((await worktree.type()) === "tree") {
		scan.fallback = await incompatibleDirectory(stage);
		return;
	}
	if (
		isExecutableMode(await stage?.mode()) ||
		isExecutableMode(await head?.mode())
	)
		scan.executable.add(filepath);
	recordChange(scan, filepath, await blobDiffers(scan, entry));
	if (!(await matchesHead(head, stage))) scan.clean = false;
}

async function incompatibleDirectory(stage: WalkerEntry | null) {
	return stage ? (await stage.type()) !== "tree" : false;
}

function recordChange(scan: Scan, filepath: string, changed: boolean | null) {
	if (changed) scan.files.push(filepath);
	if (changed !== false) scan.clean = false;
	scan.fallback = changed === null || scan.files.length > smallBatchLimit;
}

async function matchesHead(
	head: WalkerEntry | null,
	stage: WalkerEntry | null,
) {
	if (!head || !stage) return false;
	if ((await head.type()) !== "blob") return false;
	return (
		(await head.oid()) === (await stage.oid()) &&
		(await head.mode()) === (await stage.mode())
	);
}

async function blobDiffers(
	scan: Scan,
	{ filepath, worktree, stage }: GitStatusEntry,
) {
	if (!worktree) return false;
	const mode = await worktree.mode();
	if (mode !== 0o100644 && mode !== 0o100755) return null;
	if (!stage) return true;
	if ((await stage.type()) !== "blob") return null;
	const oid = hasReliableSubsecondCtime(scan.context)
		? await worktree.oid()
		: await readWorkingTreeOid(scan, filepath);
	return (
		oid !== (await stage.oid()) ||
		!sameTrackedFileMode(mode, await stage.mode())
	);
}

function hasReliableSubsecondCtime(context: GitVaultContext) {
	return (
		"reliableSubsecondCtime" in context.fs &&
		context.fs.reliableSubsecondCtime === true
	);
}

async function readWorkingTreeOid(scan: Scan, filepath: string) {
	// Non-native adapters cannot promise subsecond change metadata; verify bytes.
	const { oid } = await git.hashBlob({ object: await scan.read(filepath) });
	return oid;
}
