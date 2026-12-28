import { randomUUID } from "node:crypto";
import {
	DELETED_NOTES_MAX,
	type DeletedNote,
} from "../../../packages/protocol/src/index.ts";
import { buildVaultIndex } from "../../../packages/vault-index/src/index.ts";
import { VaultError } from "./errors.ts";
import type { GitRepo } from "./gitRepo.ts";
import { coAuthorName } from "./noteHistory.ts";
import { isNote, vaultPath } from "./paths.ts";

/**
 * The notes that were deleted and are not there again (protocol 1.13, ADR 0353). Nothing keeps
 * a list of them: a deletion is a commit, and the note's last version is the commit before it.
 */

const FIELD = "\x1f";
const RECORD = "\x1e";
const LOG_FORMAT = `%x1e${["%P", "%cI", "%an", "%(trailers:key=Co-authored-by,valueonly,separator=%x1d)"].join("%x1f")}%x1f`;
/** What `git log --raw -z` prints before the path of a deleted file; the first group is its blob. */
const DELETED_FILE = /^\n?:\d{6} \d{6} ([0-9a-f]+) [0-9a-f]+ D$/;

/** A deleted note whose title and type still have to be read from its last content. */
interface Deletion extends Omit<DeletedNote, "title" | "type"> {
	blob: string;
}

/** The time a request asks for as git reads it; null for everything the history knows. */
export function deletedSince(value: string | null): string | null {
	if (value === null) return null;
	const time = Date.parse(value);
	if (Number.isNaN(time))
		throw new VaultError(400, "invalid_request", "since must be an ISO time");
	return new Date(time).toISOString();
}

function deletedFiles(changes: string): { blob: string; path: string }[] {
	const files: { blob: string; path: string }[] = [];
	let blob: string | null = null;
	for (const part of changes.split("\0")) {
		if (blob) files.push({ blob, path: part });
		blob = blob ? null : (DELETED_FILE.exec(part)?.[1] ?? null);
	}
	return files;
}

function deletionsOf(commit: string): Deletion[] {
	const [checkpoint, deletedAt, committer, trailers, changes] =
		commit.split(FIELD);
	if (!checkpoint || !changes) return [];
	const deletedBy = coAuthorName(trailers) || committer;
	return deletedFiles(changes).map((file) => ({
		...file,
		checkpoint,
		deletedAt,
		deletedBy,
	}));
}

/** Whether the vault shows the file as a note: hidden folders never appear in it. */
function isVisibleNote(path: string): boolean {
	if (!isNote(path)) return false;
	try {
		return vaultPath(path)
			.split("/")
			.every((segment) => !segment.startsWith("."));
	} catch {
		return false;
	}
}

/** The latest deletion of every note that is gone, newest first. */
function notesStillGone(
	deletions: Deletion[],
	present: Iterable<string>,
): Deletion[] {
	const known = new Set(present);
	return deletions.filter(({ path }) => {
		if (known.has(path) || !isVisibleNote(path)) return false;
		known.add(path);
		return true;
	});
}

/** The text of each blob, by its id. */
async function readBlobs(
	repo: GitRepo,
	blobs: string[],
): Promise<Map<string, string>> {
	// No note contains a marker made up for this one request.
	const marker = randomUUID();
	const { stdout } = await repo.run(
		["cat-file", `--batch=${marker}%(objectname)`],
		{ input: `${blobs.join("\n")}\n` },
	);
	return new Map(
		stdout
			.split(marker)
			.slice(1)
			.map((object) => {
				const headerEnd = object.indexOf("\n");
				return [object.slice(0, headerEnd), object.slice(headerEnd + 1)];
			}),
	);
}

/** The title and the type the vault's own list would show for a note with this content. */
function shownAs(
	path: string,
	content: string,
): Pick<DeletedNote, "title" | "type"> {
	const [entry] = buildVaultIndex([
		{
			relativePath: path,
			content,
			size: content.length,
			createdAt: null,
			modifiedAt: null,
		},
	]);
	return { title: entry.title, type: entry.isA ?? null };
}

/** The notes deleted since a time, newest first and at most `DELETED_NOTES_MAX`. */
export async function deletedNotes(
	repo: GitRepo,
	since: string | null,
): Promise<DeletedNote[]> {
	const log = await repo.run([
		"log",
		"-M",
		"--diff-filter=D",
		"--raw",
		"--no-abbrev",
		"-z",
		`--format=${LOG_FORMAT}`,
		...(since ? [`--since=${since}`] : []),
		"HEAD",
	]);
	const deletions = log.stdout.split(RECORD).flatMap(deletionsOf);
	if (deletions.length === 0) return [];
	const tree = await repo.run(["ls-tree", "-r", "-z", "--name-only", "HEAD"]);
	const gone = notesStillGone(deletions, tree.stdout.split("\0")).slice(
		0,
		DELETED_NOTES_MAX,
	);
	if (gone.length === 0) return [];
	const contents = await readBlobs(
		repo,
		gone.map(({ blob }) => blob),
	);
	return gone.map(({ blob, ...note }) => ({
		...note,
		...shownAs(note.path, contents.get(blob) ?? ""),
	}));
}
