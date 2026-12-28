import { readBlobs } from "../blobs.ts";
import type { GitRepo } from "../gitRepo.ts";
import { type VaultPath, visibleNote } from "../paths.ts";
import type { BlobChange, TrailCommit } from "./commits.ts";
import {
	isEditedNote,
	isSameNote,
	type NoteText,
	noteTextOf,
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

/** How many notes of a big commit are held in memory at once. */
const NOTES_AT_ONCE = 200;

interface OldNote {
	readonly path: VaultPath;
	readonly text: NoteText;
	/** What no other note had before the commit. */
	readonly own: readonly string[];
}

const textIn = (texts: ReadonlyMap<string, string>, blob: string): NoteText =>
	noteTextOf(texts.get(blob) ?? "");

/** The notes this commit wrote that practically have the text of the note as it was. */
async function carriersOf(
	repo: GitRepo,
	note: OldNote,
	changes: readonly BlobChange[],
): Promise<VaultPath[]> {
	const written = changes.flatMap(({ path, after }) => {
		const visible = after === null ? null : visibleNote(path);
		return after === null || visible === null || visible === note.path
			? []
			: [{ path: visible, blob: after }];
	});
	const carriers: VaultPath[] = [];
	for (let start = 0; start < written.length; start += NOTES_AT_ONCE) {
		const part = written.slice(start, start + NOTES_AT_ONCE);
		const texts = await readBlobs(
			repo,
			part.map(({ blob }) => blob),
		);
		for (const { path, blob } of part) {
			if (isSameNote(note.text, note.own, textIn(texts, blob)))
				carriers.push(path);
		}
	}
	return carriers;
}

/** The own text of the note a commit changed or removed, as it was before the commit. */
export async function noteBefore(
	repo: GitRepo,
	tree: string,
	{ path, blob }: { path: VaultPath; blob: string },
): Promise<OldNote> {
	const text = textIn(await readBlobs(repo, [blob]), blob);
	return { path, text, own: await ownPieces(repo, { tree, path, text }) };
}

async function textOf(
	repo: GitRepo,
	blob: string | null,
): Promise<NoteText | null> {
	return blob ? textIn(await readBlobs(repo, [blob]), blob) : null;
}

/** The one path the text of a note leaves for it; null when it is none or could be several. */
function onlyOne(paths: readonly VaultPath[]): Step | null {
	const [path] = paths;
	return paths.length === 1 ? { path, sure: false } : null;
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
	const change = changes.find((entry) => entry.path === path);
	if (!change?.before) return { path, sure: true };
	const note = await noteBefore(repo, tree, { path, blob: change.before });
	const now = await textOf(repo, change.after);
	if (now && isSameNote(note.text, note.own, now)) return { path, sure: false };
	const carriers = await carriersOf(repo, note, changes);
	// With its text in another note and partly still here, it is open which one was shared.
	const isEdited = now !== null && isEditedNote(note.text, note.own, now);
	return onlyOne(isEdited ? [...carriers, path] : carriers);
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
