import { readBlobs, readBlobsInBatches } from "../blobs.ts";
import type { GitRepo } from "../gitRepo.ts";
import { isNote, type VaultPath, visibleNote } from "../paths.ts";
import type { BlobChange, TrailCommit } from "./commits.ts";
import { isCorrected, NoteEdit } from "./noteEdits.ts";
import {
	isSameNote,
	type NoteText,
	noteTextOf,
	type OldNote,
	ownPieces,
} from "./noteText.ts";
import { isServerChange, movedByServer } from "./serverCommits.ts";

/** What one parent of a commit held, and what the commit changed about it. */
export interface Side {
	readonly tree: string;
	readonly changes: readonly BlobChange[];
}

/** Where a note is after a commit. `sure` when that needed no look at the text. */
export interface Step {
	readonly path: VaultPath;
	readonly sure: boolean;
}

/** A version of another note, before or after a commit. */
interface Version {
	readonly path: string;
	readonly blob: string;
}

interface Written extends Version {
	readonly isNew: boolean;
}

interface Former extends Version {
	readonly isGone: boolean;
}

/** Each version with its text, which is null when it is longer than any note. */
async function* read<V extends Version>(
	repo: GitRepo,
	versions: readonly V[],
): AsyncGenerator<V & { readonly text: NoteText | null }> {
	const blobs = versions.map(({ blob }) => blob);
	for await (const texts of readBlobsInBatches(repo, blobs)) {
		for (const version of versions) {
			const content = texts.get(version.blob);
			if (content === undefined) continue;
			yield { ...version, text: content === null ? null : noteTextOf(content) };
		}
	}
}

/** What a commit did to the other notes, also to those in hidden folders. */
function otherNotes(
	path: VaultPath,
	changes: readonly BlobChange[],
): BlobChange[] {
	return changes.filter(
		(change) =>
			change.path !== path &&
			isNote(change.path) &&
			change.before !== change.after,
	);
}

const written = (changes: readonly BlobChange[]): Written[] =>
	changes.flatMap(({ path, before, after }) =>
		after === null ? [] : [{ path, blob: after, isNew: before === null }],
	);

const former = (changes: readonly BlobChange[]): Former[] =>
	changes.flatMap(({ path, before, after }) =>
		before === null ? [] : [{ path, blob: before, isGone: after === null }],
	);

/** The notes a commit wrote that practically have the text of the note as it was. */
async function carriersOf(
	repo: GitRepo,
	note: OldNote,
	others: readonly BlobChange[],
): Promise<VaultPath[]> {
	const carriers: VaultPath[] = [];
	for await (const { path, text } of read(repo, written(others))) {
		const visible = visibleNote(path);
		const isSame = text !== null && isSameNote(note, text);
		if (visible && isSame) carriers.push(visible);
	}
	return carriers;
}

/** Whether another note of the commit could be the one that was here, or have been this one. */
async function isInDoubt(
	repo: GitRepo,
	edit: NoteEdit,
	others: readonly BlobChange[],
): Promise<boolean> {
	for await (const other of read(repo, written(others))) {
		if (edit.mayHaveGoneTo(other)) return true;
	}
	if (!edit.isHardlyKnown) return false;
	for await (const other of read(repo, former(others))) {
		if (edit.mayHaveComeFrom(other)) return true;
	}
	return false;
}

async function textOf(repo: GitRepo, blob: string): Promise<NoteText> {
	return noteTextOf((await readBlobs(repo, [blob])).get(blob) ?? "");
}

/** The own text of the note a commit changed or removed, as it was before the commit. */
export async function noteBefore(
	repo: GitRepo,
	tree: string,
	{ path, blob }: { path: VaultPath; blob: string },
): Promise<OldNote> {
	const text = await textOf(repo, blob);
	return { path, text, own: await ownPieces(repo, { tree, path, text }) };
}

/** The one path the text of a note leaves for it; null when it is none or could be several. */
function onlyOne(paths: readonly VaultPath[]): Step | null {
	const [path] = paths;
	return paths.length === 1 ? { path, sure: false } : null;
}

/** What a commit did to the text of a note that was there before; null when it left it alone. */
function changeOf(
	path: VaultPath,
	changes: readonly BlobChange[],
): { before: string; after: string | null } | null {
	const change = changes.find((entry) => entry.path === path);
	if (!change?.before || change.before === change.after) return null;
	return { before: change.before, after: change.after };
}

/** What a file has after a commit; null when it is gone, or was another note until then. */
async function textHere(
	repo: GitRepo,
	blob: string | null,
	others: readonly BlobChange[],
): Promise<NoteText | null> {
	const isAnothers = others.some(({ before }) => before === blob);
	return blob === null || isAnothers ? null : textOf(repo, blob);
}

/**
 * Where the note is after a commit somebody made with git, judged by its text. Null when it is
 * gone, and also when it cannot be told for certain: nobody may get to see another note.
 */
async function stepByText(
	repo: GitRepo,
	path: VaultPath,
	{ tree, changes }: Side,
): Promise<Step | null> {
	const change = changeOf(path, changes);
	if (!change) return { path, sure: true };
	const others = otherNotes(path, changes);
	const note = await noteBefore(repo, tree, { path, blob: change.before });
	const now = await textHere(repo, change.after, others);
	if (now && isCorrected(note, now)) return { path, sure: false };
	const edit = now && new NoteEdit(note, now);
	if (!edit?.isPossible()) return onlyOne(await carriersOf(repo, note, others));
	return (await isInDoubt(repo, edit, others)) ? null : { path, sure: false };
}

/** Where a commit of this server left the note. */
function stepByServer(
	subject: string,
	path: VaultPath,
	changes: readonly BlobChange[],
): Step | null {
	const change = changes.find((entry) => entry.path === path);
	if (!change || change.after !== null) return { path, sure: true };
	const target = movedByServer(subject, path, changes);
	return target && { path: target, sure: true };
}

/** Where the note at `path` is after `commit`, seen from one of its parents; null when gone. */
export async function stepOver(
	repo: GitRepo,
	commit: TrailCommit,
	{ path, side }: { path: VaultPath; side: Side },
): Promise<Step | null> {
	return isServerChange(commit, repo.committerEmail)
		? stepByServer(commit.subject, path, side.changes)
		: stepByText(repo, path, side);
}
