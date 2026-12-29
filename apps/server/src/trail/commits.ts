import type { GitRepo } from "../gitRepo.ts";

/** What following a note needs to know of one commit. */
export interface TrailCommit {
	readonly id: string;
	readonly parents: readonly string[];
	readonly tree: string;
	readonly committer: string;
	readonly subject: string;
}

/** What one path held before and after: the blob of a regular file, else null. */
export interface BlobChange {
	readonly path: string;
	readonly before: string | null;
	readonly after: string | null;
}

/** Two commits, of which the later one may build on the earlier one. */
export interface Span {
	readonly from: string;
	readonly to: string;
}

/** The commits on the way from one commit to another, and what each changed. */
export interface CommitRange {
	/** Each commit after its parents; the last one is where the range ends. */
	readonly commits: readonly TrailCommit[];
	/** Whether a commit is one of these, or the one the range starts from. */
	readonly has: (commit: string) => boolean;
	readonly treeOf: (commit: string) => string;
	/** What a commit changed, seen from one of its parents. */
	readonly changesBetween: (step: Span) => readonly BlobChange[];
}

const COMMIT_FORMAT = "%H%x00%P%x00%T%x00%ce%x00%s";
const REGULAR_FILE = "100";

/** The id of the object a revision names, or null when git ends with one of `missing`. */
async function objectOf(
	repo: GitRepo,
	revision: string,
	missing: readonly number[],
): Promise<string | null> {
	const { stdout, code } = await repo.run(
		["rev-parse", "--verify", "--quiet", revision],
		{ okCodes: missing },
	);
	return code === 0 ? stdout.trim() : null;
}

/** The tree of a commit, or null when the repository does not have the commit. */
export const treeOf = (repo: GitRepo, commit: string): Promise<string | null> =>
	objectOf(repo, `${commit}^{tree}`, [1]);

/** The full id of the commit an abbreviated one stands for, or null when there is no such commit. */
export const commitNamed = (
	repo: GitRepo,
	abbreviated: string,
): Promise<string | null> =>
	objectOf(repo, `${abbreviated}^{commit}`, [1, 128]);

/** Whether the span ends in the commit it starts from, or in one that builds on it. */
export async function buildsOn(
	repo: GitRepo,
	{ from, to }: Span,
): Promise<boolean> {
	const { code } = await repo.run(["merge-base", "--is-ancestor", from, to], {
		okCodes: [1],
	});
	return code === 0;
}

/** How many commits the head is ahead of one it builds on; null when it does not build on it. */
export async function commitsSince(
	repo: GitRepo,
	commit: string,
): Promise<number | null> {
	const { stdout } = await repo.run([
		"rev-list",
		"--left-right",
		"--count",
		`${commit}...HEAD`,
	]);
	const [missing, ahead] = stdout.trim().split("\t").map(Number);
	return missing === 0 ? ahead : null;
}

/** A path, and a time (ms) by the committers' clocks, which only know whole seconds. */
export interface PathAndTime {
	readonly path: string;
	readonly time: number;
}

/** The first commit git lists for the options, of those until a time that touched the path. */
async function firstCommit(
	repo: GitRepo,
	options: readonly string[],
	{ path, time }: PathAndTime,
): Promise<string | null> {
	const until = `--min-age=${Math.floor(time / 1000)}`;
	const args = ["rev-list", until, ...options, "--", path];
	const { stdout } = await repo.run(args);
	return stdout.split("\n")[0] || null;
}

/** The last commit until a time that touched `path`. */
export const lastChange = (
	repo: GitRepo,
	until: PathAndTime,
): Promise<string | null> => firstCommit(repo, ["-1", "HEAD"], until);

/** The first commit until a time that touched `path`, of those after `commit` or of all. */
export const firstChange = (
	repo: GitRepo,
	commit: string | null,
	until: PathAndTime,
): Promise<string | null> =>
	firstCommit(
		repo,
		["--reverse", commit === null ? "HEAD" : `${commit}..HEAD`],
		until,
	);

/** The blob of the regular file at `path` in a commit or tree, or null when there is none. */
export async function blobAt(
	repo: GitRepo,
	{ tree, path }: { readonly tree: string; readonly path: string },
): Promise<string | null> {
	const { stdout } = await repo.run(["ls-tree", "-z", tree, "--", path]);
	const [mode = "", , blob] = stdout.split("\t")[0].split(" ");
	return mode.startsWith(REGULAR_FILE) && blob ? blob : null;
}

function commitOf(line: string): TrailCommit {
	const [id = "", parents = "", tree = "", committer = "", subject = ""] =
		line.split("\0");
	return {
		id,
		parents: parents.split(" ").filter(Boolean),
		tree,
		committer,
		subject,
	};
}

/**
 * The commits that build on `from` and that `to` builds on. When `to` does not build on `from`,
 * the remote's history was rewritten: the way is then one single step from the one to the other.
 */
async function commitsBetween(
	repo: GitRepo,
	{ from, to }: Span,
): Promise<TrailCommit[]> {
	const { stdout } = await repo.run([
		"log",
		"--topo-order",
		"--reverse",
		"--ancestry-path",
		`--format=${COMMIT_FORMAT}`,
		`${from}..${to}`,
	]);
	const commits = stdout.split("\n").filter(Boolean).map(commitOf);
	if (commits.length > 0) return commits;
	const tree = (await treeOf(repo, to)) ?? "";
	return [{ id: to, parents: [from], tree, committer: "", subject: "" }];
}

/** One `:<mode> <mode> <blob> <blob> <letter>` of git's raw output. */
function changeOf([raw = "", path = ""]: readonly string[]): BlobChange {
	const [modeBefore = "", modeAfter = "", before = "", after = ""] = raw
		.slice(1)
		.split(" ");
	return {
		path,
		before: modeBefore.startsWith(REGULAR_FILE) ? before : null,
		after: modeAfter.startsWith(REGULAR_FILE) ? after : null,
	};
}

/** Git's answer for several pairs of trees: a line `<tree> <tree>`, then what differs. */
function parseTreeDiffs(stdout: string): Map<string, BlobChange[]> {
	const diffs = new Map<string, BlobChange[]>();
	let changes: BlobChange[] = [];
	const fields = stdout.split("\0");
	for (let index = 0; index < fields.length; index += 2) {
		const lines = (fields.at(index) ?? "").split("\n");
		const raw = lines.pop() ?? "";
		for (const pair of lines) {
			changes = [];
			diffs.set(pair, changes);
		}
		if (raw)
			changes.push(changeOf([raw, ...fields.slice(index + 1, index + 2)]));
	}
	return diffs;
}

async function treeDiffs(
	repo: GitRepo,
	pairs: ReadonlySet<string>,
): Promise<Map<string, BlobChange[]>> {
	const { stdout } = await repo.run(
		[
			"diff-tree",
			"--stdin",
			"-r",
			"--raw",
			"-z",
			"--no-renames",
			"--no-abbrev",
		],
		{ input: `${[...pairs].join("\n")}\n` },
	);
	return parseTreeDiffs(stdout);
}

/** What a commit changed, seen from one of its parents. */
export interface ParentDiff {
	readonly parent: string;
	readonly changes: readonly BlobChange[];
}

/** A commit, with what it changed seen from each of its parents. */
export interface CommitWithDiffs extends TrailCommit {
	readonly diffs: readonly ParentDiff[];
}

/** Reads the commits that are named, and none of those before them. */
async function commitsNamed(
	repo: GitRepo,
	ids: readonly string[],
): Promise<TrailCommit[]> {
	if (ids.length === 0) return [];
	const { stdout } = await repo.run(
		["log", "--no-walk=unsorted", "--stdin", `--format=${COMMIT_FORMAT}`],
		{ input: `${ids.join("\n")}\n` },
	);
	return stdout.split("\n").filter(Boolean).map(commitOf);
}

/** Reads several commits by their ids, each with what it changed. */
export async function readDiffs(
	repo: GitRepo,
	ids: readonly string[],
): Promise<Map<string, CommitWithDiffs>> {
	const commits = await commitsNamed(repo, ids);
	const parents = new Set(commits.flatMap((commit) => commit.parents));
	const trees = new Map(
		(await commitsNamed(repo, [...parents])).map(({ id, tree }) => [id, tree]),
	);
	const withDiffs = commits.map((commit) => ({
		commit,
		pairs: commit.parents.map((parent) => ({
			parent,
			pair: `${trees.get(parent)} ${commit.tree}`,
		})),
	}));
	const pairs = withDiffs.flatMap((entry) => entry.pairs);
	const diffs = await treeDiffs(repo, new Set(pairs.map(({ pair }) => pair)));
	return new Map(
		withDiffs.map(({ commit, pairs: own }) => [
			commit.id,
			{
				...commit,
				diffs: own.map(({ parent, pair }) => ({
					parent,
					changes: diffs.get(pair) ?? [],
				})),
			},
		]),
	);
}

/** Reads the way from one commit, whose tree is known, to another. */
export async function readRange(
	repo: GitRepo,
	{ tree: start, ...span }: Span & { readonly tree: string },
): Promise<CommitRange> {
	const commits = await commitsBetween(repo, span);
	const trees = new Map([[span.from, start]]);
	for (const { id, tree } of commits) trees.set(id, tree);
	const tree = (commit: string): string => trees.get(commit) ?? "";
	const pairOf = ({ from, to }: Span): string => `${tree(from)} ${tree(to)}`;
	const pairs = commits.flatMap(({ id, parents }) =>
		parents
			.filter((parent) => trees.has(parent))
			.map((parent) => pairOf({ from: parent, to: id })),
	);
	const diffs = await treeDiffs(repo, new Set(pairs));
	return {
		commits,
		has: (commit) => trees.has(commit),
		treeOf: tree,
		changesBetween: (step) => diffs.get(pairOf(step)) ?? [],
	};
}
