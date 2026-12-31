import { BoundedMap } from "../boundedMap.ts";
import type { CommitSignature } from "../commitWriters.ts";
import type { GitRepo } from "../gitRepo.ts";
import { buildsOn, type Span } from "../trail/commits.ts";

/** A file, named by its path in one commit. */
export interface FileAt {
	readonly path: string;
	readonly commit: string;
}

/** What one commit made of the file at a path. */
export interface FileVersion extends CommitSignature {
	readonly id: string;
	/** The versions this one goes on from: several where a merge brought them together. */
	readonly previous: readonly string[];
	/** The file's content, or null where the commit deleted it. */
	readonly blob: string | null;
}

type Signed = Omit<FileVersion, "blob">;

interface KnownVersions {
	readonly commit: string;
	readonly versions: readonly FileVersion[];
}

const FORMAT = "%H%x00%P%x00%ae%x00%ce%x00%B";
const FIELDS = 5;
const BLOB = /^([0-9a-f]+) blob$/;
const MAX_KNOWN = 200;

function signedOf(fields: readonly string[]): Signed {
	const [id = "", previous = "", author = "", committer = "", message = ""] =
		fields;
	return {
		id,
		previous: previous.split(" ").filter(Boolean),
		author,
		committer,
		message,
	};
}

/**
 * The commits that changed the file, the oldest first. A side that a merge threw away is
 * among them, too: what somebody wrote there may come back.
 */
async function commitsOf(
	repo: GitRepo,
	{ path, commit }: FileAt,
): Promise<Signed[]> {
	const { stdout } = await repo.run([
		"log",
		"--topo-order",
		"--simplify-merges",
		"--parents",
		"-z",
		`--format=${FORMAT}`,
		commit,
		"--",
		path,
	]);
	const fields = stdout.split("\0");
	const count = Math.floor(fields.length / FIELDS);
	return Array.from({ length: count }, (_, index) =>
		signedOf(fields.slice(index * FIELDS, (index + 1) * FIELDS)),
	).reverse();
}

/** What git is asked for a file. A path with a line break would be two questions. */
function question({ path, commit }: FileAt): string {
	return path.includes("\n") ? "\n" : `${commit}:${path}\n`;
}

/** The content of each of the files, or null for one that isn't there. */
export async function blobsOf(
	repo: GitRepo,
	files: readonly FileAt[],
): Promise<(string | null)[]> {
	if (files.length === 0) return [];
	const { stdout } = await repo.run(
		["cat-file", "--batch-check=%(objectname) %(objecttype)"],
		{ input: files.map(question).join("") },
	);
	const lines = stdout.split("\n").slice(0, files.length);
	return lines.map((line) => BLOB.exec(line)?.[1] ?? null);
}

async function readVersions(
	repo: GitRepo,
	file: FileAt,
): Promise<FileVersion[]> {
	const { path } = file;
	const commits = await commitsOf(repo, file);
	const versions = commits.map(({ id }) => ({ path, commit: id }));
	const blobs = await blobsOf(repo, versions);
	return commits.map((commit, index) => ({
		...commit,
		blob: blobs.at(index) ?? null,
	}));
}

/** The versions of files, remembered for as long as nothing changes them. */
export class FileVersions {
	private readonly repo: GitRepo;
	private readonly known = new BoundedMap<KnownVersions>(MAX_KNOWN);

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** Every version of the file up to a commit, each after those it goes on from. */
	async upTo(file: FileAt): Promise<readonly FileVersion[]> {
		const { path, commit } = file;
		const known = this.known.get(path);
		const isCurrent =
			known !== undefined &&
			(await this.isUntouched(path, { from: known.commit, to: commit }));
		const versions = isCurrent
			? known.versions
			: await readVersions(this.repo, file);
		this.known.set(path, { commit, versions });
		return versions;
	}

	private async isUntouched(path: string, span: Span): Promise<boolean> {
		if (span.from === span.to) return true;
		if (!(await buildsOn(this.repo, span))) return false;
		const { stdout } = await this.repo.run([
			"rev-list",
			"-1",
			"--full-history",
			`${span.from}..${span.to}`,
			"--",
			path,
		]);
		return stdout === "";
	}
}
