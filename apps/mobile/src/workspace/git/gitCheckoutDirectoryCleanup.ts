import git from "isomorphic-git";
import type { GitVaultContext } from "./gitVault";

export async function removedCheckoutFiles(
	context: GitVaultContext,
	before: string,
	target: string,
) {
	const [previous, next] = await Promise.all([
		git.readTree({ ...context, oid: before }),
		git.readTree({ ...context, oid: target }),
	]);
	return removedEntries(context, previous.tree, next.tree);
}

async function removedEntries(
	context: GitVaultContext,
	previous: Array<{ path: string; oid: string; type: string }>,
	next: Array<{ path: string; oid: string; type: string }>,
	parent = "",
): Promise<string[]> {
	const nextByPath = new Map(next.map((entry) => [entry.path, entry]));
	const removed: string[] = [];
	for (const entry of previous) {
		removed.push(
			...(await removedEntryPaths(
				context,
				entry,
				nextByPath.get(entry.path),
				parent,
			)),
		);
	}
	return removed;
}

async function removedEntryPaths(
	context: GitVaultContext,
	entry: { path: string; oid: string; type: string },
	current: { path: string; oid: string; type: string } | undefined,
	parent: string,
) {
	const path = parent ? `${parent}/${entry.path}` : entry.path;
	if (isRemovedBlob(entry, current)) return [path];
	if (!needsDirectoryWalk(entry, current)) return [];
	return readRemovedDirectoryEntries(context, entry, current, path);
}

function isRemovedBlob(
	entry: { type: string },
	current: { type: string } | undefined,
) {
	return entry.type === "blob" && current?.type !== "blob";
}

function needsDirectoryWalk(
	entry: { oid: string; type: string },
	current: { oid: string; type: string } | undefined,
) {
	return (
		entry.type === "tree" &&
		!(current?.type === "tree" && current.oid === entry.oid)
	);
}

async function readRemovedDirectoryEntries(
	context: GitVaultContext,
	entry: { oid: string },
	current: { oid: string; type: string } | undefined,
	path: string,
) {
	const oldTree = await git.readTree({ ...context, oid: entry.oid });
	const newTree =
		current?.type === "tree"
			? await git.readTree({ ...context, oid: current.oid })
			: { tree: [] };
	return removedEntries(context, oldTree.tree, newTree.tree, path);
}

export async function pruneEmptyCheckoutDirectories(
	context: GitVaultContext,
	removedFiles: string[],
) {
	const directories = new Set<string>();
	for (const file of removedFiles) {
		const parts = file.split("/");
		for (let length = parts.length - 1; length > 0; length--) {
			directories.add(parts.slice(0, length).join("/"));
		}
	}

	const deepestFirst = [...directories].sort(
		(left, right) => directoryDepth(right) - directoryDepth(left),
	);
	for (const path of deepestFirst) await removeIfEmpty(context, path);
}

async function removeIfEmpty(context: GitVaultContext, path: string) {
	const fileSystem = context.fs;
	if (!("promises" in fileSystem))
		throw new Error("asyncGitFileSystemRequired");
	try {
		const entry = await fileSystem.promises.lstat(`${context.dir}/${path}`);
		if (entry.isDirectory())
			await fileSystem.promises.rmdir(`${context.dir}/${path}`);
	} catch (error) {
		if (!isDirectoryAlreadyAbsentOrNonEmpty(error)) throw error;
	}
}

function directoryDepth(path: string) {
	return path.split("/").length;
}

function isDirectoryAlreadyAbsentOrNonEmpty(error: unknown) {
	return (
		error !== null &&
		typeof error === "object" &&
		"code" in error &&
		(error.code === "ENOENT" || error.code === "ENOTEMPTY")
	);
}
