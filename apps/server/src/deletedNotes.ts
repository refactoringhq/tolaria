import { randomUUID } from "node:crypto";
import type {
	DeletedNote,
	DeletedNotesResponse,
} from "../../../packages/protocol/src/index.ts";
import { buildVaultIndex } from "../../../packages/vault-index/src/index.ts";
import { VaultError } from "./errors.ts";
import type { GitRepo } from "./gitRepo.ts";
import { coAuthorName } from "./noteHistory.ts";
import { isNote, vaultPath } from "./paths.ts";

/**
 * The notes that were deleted and are not there again (protocol 1.13, ADR 0353). Nothing keeps
 * a list of them: a deletion is a commit, and the note's last version is the commit before it.
 * The list is handed out in parts, because git needs seconds for a long history of a big vault.
 */

const FIELD = "\x1f";
const RECORD = "\x1e";
const LOG_FORMAT = `%x1e${["%H", "%P", "%cI", "%an", "%(trailers:key=Co-authored-by,valueonly,separator=%x1d)"].join("%x1f")}%x1f`;
/** What `git log --raw -z` prints before the path of a deleted file; the first group is its blob. */
const DELETED_FILE = /^\n?:\d{6} \d{6} ([0-9a-f]+) [0-9a-f]+ D$/;
/** How many commits one part looks through at most. */
const COMMITS_PER_PART = 2000;
/** A place in the list: a commit, and how many of its deletions come before that place. */
const CURSOR = /^([0-9a-f]{40}|[0-9a-f]{64})\.(\d{1,9})$/;

export interface DeletedNotesQuery {
	/** Leaves out what was deleted before this time; null for everything the history knows. */
	since: string | null;
	/** The `next` of the part before; null for the first one. */
	cursor: string | null;
	/** How many notes a part holds at most. */
	limit: number;
}

/** A deleted note whose title and type still have to be read from its last content. */
interface Deletion extends Omit<DeletedNote, "title" | "type"> {
	blob: string;
	/** The place in the list behind it. */
	next: string;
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

function deletionsOf(record: string): Deletion[] {
	const [commit, checkpoint, deletedAt, committer, trailers, changes] =
		record.split(FIELD);
	if (!checkpoint || !changes) return [];
	const deletedBy = coAuthorName(trailers) || committer;
	return deletedFiles(changes).map((file, index) => ({
		...file,
		checkpoint,
		deletedAt,
		deletedBy,
		next: `${commit}.${index + 1}`,
	}));
}

/** The commits to look through for one part, and what the part before had of the first one. */
interface Stretch {
	commits: string[];
	skip: number;
	/** The place where the part after it begins; null at the end of the history. */
	next: string | null;
}

function placeOf(cursor: string | null, history: string[]): [number, number] {
	if (cursor === null) return [0, 0];
	const [, commit, skip] = CURSOR.exec(cursor) ?? [];
	const index = commit ? history.indexOf(commit) : -1;
	if (index >= 0) return [index, Number(skip)];
	throw new VaultError(
		400,
		"invalid_request",
		"cursor is not a place in this list",
	);
}

async function stretchOf(
	repo: GitRepo,
	{ since, cursor }: DeletedNotesQuery,
): Promise<Stretch> {
	const range = since ? [`--since=${since}`, "HEAD"] : ["HEAD"];
	const { stdout } = await repo.run(["rev-list", ...range]);
	const history = stdout.split("\n").filter(Boolean);
	const [start, skip] = placeOf(cursor, history);
	const end = start + COMMITS_PER_PART;
	const following = history.at(end);
	return {
		commits: history.slice(start, end),
		skip,
		next: following ? `${following}.0` : null,
	};
}

/** What the stretch deleted that the parts before did not have, and the place behind it. */
interface Found {
	deletions: Deletion[];
	next: string | null;
}

/** Looks through the stretch, and stops early when enough commits for the part deleted something. */
async function deletionsIn(
	repo: GitRepo,
	{ commits, skip, next }: Stretch,
	limit: number,
): Promise<Found> {
	// Without a commit to look at, git would look at the latest one.
	if (commits.length === 0) return { deletions: [], next };
	// One more than the part holds shows that others follow; the first one may be used up.
	const enough = limit + 2;
	const { stdout } = await repo.run(
		[
			"log",
			// Before `--no-walk`, which it would undo: git then goes on past these commits.
			`--max-count=${enough}`,
			"--no-walk=unsorted",
			"--stdin",
			"-M",
			"--diff-filter=D",
			"--raw",
			"--no-abbrev",
			"-z",
			`--format=${LOG_FORMAT}`,
		],
		{ input: `${commits.join("\n")}\n` },
	);
	const records = stdout.split(RECORD).slice(1);
	const deletions = records.flatMap(deletionsOf);
	const stopped =
		records.length === enough ? deletions.at(-1)?.next : undefined;
	return { deletions: deletions.slice(skip), next: stopped ?? next };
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

/** The latest of these deletions of every note that is gone, newest first. */
async function notesStillGone(
	repo: GitRepo,
	deletions: Deletion[],
): Promise<Deletion[]> {
	if (deletions.length === 0) return [];
	const tree = await repo.run(["ls-tree", "-r", "-z", "--name-only", "HEAD"]);
	const known = new Set(tree.stdout.split("\0"));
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

/** The notes as the list shows them, with what their last content says. */
async function described(
	repo: GitRepo,
	deletions: Deletion[],
): Promise<DeletedNote[]> {
	if (deletions.length === 0) return [];
	const contents = await readBlobs(
		repo,
		deletions.map(({ blob }) => blob),
	);
	return deletions.map(({ path, deletedAt, deletedBy, checkpoint, blob }) => ({
		path,
		...shownAs(path, contents.get(blob) ?? ""),
		deletedAt,
		deletedBy,
		checkpoint,
	}));
}

/** One part of the notes that were deleted and are not there again, newest first. */
export async function deletedNotes(
	repo: GitRepo,
	query: DeletedNotesQuery,
): Promise<DeletedNotesResponse> {
	const { limit } = query;
	const stretch = await stretchOf(repo, query);
	const { deletions, next } = await deletionsIn(repo, stretch, limit);
	const gone = await notesStillGone(repo, deletions);
	const part = gone.slice(0, limit);
	const last = gone.length > part.length ? part.at(-1) : undefined;
	return { notes: await described(repo, part), next: last?.next ?? next };
}
