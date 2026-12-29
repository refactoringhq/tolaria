import { type VaultPath, visibleNote } from "../paths.ts";
import type { BlobChange, TrailCommit } from "./commits.ts";

/**
 * The commits this server makes itself. Each does one thing and says so in its first line, so
 * what happened to a note in one is certain: nothing has to be guessed from the text.
 */

const OWN_CHANGES = [
	"Update ",
	"Create ",
	"Rename ",
	"Retitle ",
	"Delete ",
	"Restore ",
	"Conflict copy of ",
];
const RESTORED_FROM = / from ([0-9a-f]{12})$/;

export function isServerChange(
	{ committer, parents, subject }: TrailCommit,
	server: string,
): boolean {
	return (
		committer === server &&
		parents.length === 1 &&
		OWN_CHANGES.some((start) => subject.startsWith(start))
	);
}

/** Every folder that contains `path`, from the top: `a`, `a/b`, … */
function foldersOf(path: string): string[] {
	const segments = path.split("/").slice(0, -1);
	return segments.map((_, index) => segments.slice(0, index + 1).join("/"));
}

/** Whether this commit of the server gave notes other names or titles, and changed no text otherwise. */
export function isRename(subject: string): boolean {
	return subject.startsWith("Rename ") || subject.startsWith("Retitle ");
}

/** Whether the first line says that `from` became `to`, by itself or with a folder it is in. */
export function saysMoved(subject: string, from: string, to: string): boolean {
	if (subject === `Rename ${from} to ${to}`) return true;
	return foldersOf(from).some((folder) => {
		const rest = from.slice(folder.length);
		if (!to.endsWith(rest)) return false;
		const target = to.slice(0, -rest.length);
		return subject === `Rename folder ${folder} to ${target}`;
	});
}

/** Where a commit of this server took the note that was at `path`; null when it deleted it. */
export function movedByServer(
	subject: string,
	path: string,
	changes: readonly BlobChange[],
): VaultPath | null {
	const target = changes.find(
		({ path: to, before, after }) =>
			before === null && after !== null && saysMoved(subject, path, to),
	);
	return target ? visibleNote(target.path) : null;
}

/** The start of the commit id a restored note was taken from; null when this restores another. */
export function restoredFrom(subject: string, path: string): string | null {
	if (!subject.startsWith(`Restore ${path} from `)) return null;
	return RESTORED_FROM.exec(subject)?.[1] ?? null;
}
