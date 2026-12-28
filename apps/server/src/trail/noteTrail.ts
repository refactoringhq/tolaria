import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import type { VaultPath } from "../paths.ts";
import {
	type BlobChange,
	blobAt,
	buildsOn,
	type CommitRange,
	changedBefore,
	commitNamed,
	commitsSince,
	readRange,
	type Span,
	type TrailCommit,
	treeOf,
} from "./commits.ts";
import { hasOwnText } from "./noteText.ts";
import { isServerChange, restoredFrom } from "./serverCommits.ts";
import { noteBefore, type Side, type Step, stepOver } from "./steps.ts";

/**
 * Following one note through the vault's history (ADR 0356). A share names a note by where it
 * was in one commit, which stays true whatever happens later. Git knows files, not notes: this
 * finds the note again after renames and moves, and never takes another note for it. When it
 * cannot be sure, the note counts as gone.
 */

/** A note, named by its path in one commit. */
export interface NoteMark {
	readonly path: VaultPath;
	readonly commit: string;
	/** A later commit in which the note is known to be gone, so the search starts there. */
	readonly goneBy?: string;
}

/** The last version of a note that is gone: the commit that still had it, and its content. */
export interface LastVersion {
	readonly commit: string;
	readonly blob: string;
}

/** Where a note is, or where it last was when it is `gone`. */
export interface NotePlace {
	readonly path: VaultPath;
	readonly gone: LastVersion | null;
}

interface KnownPlace {
	readonly commit: string;
	readonly place: NotePlace;
}

/** One parent of a commit in which the note's place is known. */
interface ParentSide extends Side {
	readonly parent: string;
	readonly place: NotePlace;
}

const MAX_KNOWN = 5000;
const MAX_RANGES = 8;

const keyOf = ({ path, commit, goneBy = "" }: NoteMark): string =>
	`${commit} ${goneBy} ${path}`;

/**
 * The one path the sides of a commit agree on, else null. A file one side left as it was is
 * the note for sure; without such a side all of them have to come to the same place.
 */
function agreedPath(
	steps: readonly (Step | null)[],
	everywhere: boolean,
): VaultPath | null {
	const sure = steps.filter((step) => step?.sure);
	const deciding = sure.length > 0 ? sure : steps;
	const [first] = deciding;
	if (!first || (sure.length === 0 && !everywhere)) return null;
	return deciding.every((step) => step?.path === first.path)
		? first.path
		: null;
}

/** The note's place after a commit that has one parent and did not touch it; most commits do not. */
function untouched(
	{ id, parents }: TrailCommit,
	places: ReadonlyMap<string, NotePlace>,
	range: CommitRange,
): NotePlace | null {
	const [parent = ""] = parents;
	const place = places.get(parent);
	if (!place || parents.length > 1) return null;
	const changes = range.changesBetween({ from: parent, to: id });
	return changes.some(({ path }) => path === place.path) ? null : place;
}

/** The note as it was before the commit that took it away. */
function goneFrom({ place, parent, changes }: ParentSide): NotePlace | null {
	const blob = changes.find(({ path }) => path === place.path)?.before;
	return blob ? { path: place.path, gone: { commit: parent, blob } } : null;
}

/** The file a commit put where there was none; null when it did not. */
function fileAdded(
	changes: readonly BlobChange[],
	path: string,
): string | null {
	const change = changes.find((entry) => entry.path === path);
	return change?.before === null ? change.after : null;
}

export class NoteTrail {
	private readonly repo: GitRepo;
	/** Where each note was last found, so that only the commits since then are looked at. */
	private readonly known = new BoundedMap<KnownPlace>(MAX_KNOWN);
	/** Notes being followed: a second request for one goes on where the first ended. */
	private readonly running = new Map<string, Promise<unknown>>();
	/** Notes are often followed together, over the same commits. */
	private readonly ranges = new BoundedMap<Promise<CommitRange>>(MAX_RANGES);

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** Where the note is now; null when the vault does not have its commit, or not the note in it. */
	place(mark: NoteMark): Promise<NotePlace | null> {
		const key = keyOf(mark);
		const before = this.running.get(key) ?? Promise.resolve();
		const run = before.then(
			() => this.follow(key, mark),
			() => this.follow(key, mark),
		);
		this.running.set(key, run);
		const done = (): void => {
			if (this.running.get(key) === run) this.running.delete(key);
		};
		run.then(done, done);
		return run;
	}

	/** Whether the note that is at a path now is the one that was there in a commit. */
	async isHere(mark: NoteMark): Promise<boolean> {
		const place = await this.place(mark);
		return place !== null && place.gone === null && place.path === mark.path;
	}

	/** Whether the note that is at `path` now was there at a time (ms), and never left since. */
	async isHereSince(path: VaultPath, time: number): Promise<boolean> {
		const commit = await changedBefore(this.repo, { path, time });
		return commit !== null && this.isHere({ path, commit });
	}

	/** How far the vault has gone on from a commit; null when it does not build on it any more. */
	commitsSince(commit: string): Promise<number | null> {
		return commitsSince(this.repo, commit);
	}

	/** Whether the note at `path` in the earlier commit is still the one there in the later one. */
	async isSame(path: VaultPath, span: Span): Promise<boolean> {
		if (span.from === span.to) return true;
		if (!(await buildsOn(this.repo, span))) return false;
		const start = await this.startOf({ path, commit: span.from });
		if (!start) return false;
		const place = await this.walk(start, span.to);
		return place.gone === null && place.path === path;
	}

	private async follow(key: string, mark: NoteMark): Promise<NotePlace | null> {
		const from = this.known.get(key) ?? (await this.startOf(mark));
		if (!from) return null;
		const commit = await this.repo.head();
		const place =
			from.commit === commit ? from.place : await this.walk(from, commit);
		this.known.set(key, { commit, place });
		return place;
	}

	private async startOf({
		path,
		commit,
		goneBy,
	}: NoteMark): Promise<KnownPlace | null> {
		const tree = await treeOf(this.repo, commit);
		const blob = tree && (await blobAt(this.repo, { tree, path }));
		if (!blob) return null;
		return goneBy && (await treeOf(this.repo, goneBy))
			? { commit: goneBy, place: { path, gone: { commit, blob } } }
			: { commit, place: { path, gone: null } };
	}

	private async range(span: Span): Promise<CommitRange> {
		for (const [key, reading] of this.ranges) {
			if (key.endsWith(` ${span.to}`) && (await reading).has(span.from))
				return reading;
		}
		return this.readRange(span);
	}

	private readRange({ from, to }: Span): Promise<CommitRange> {
		const key = `${from} ${to}`;
		const reading = treeOf(this.repo, from).then((tree) =>
			readRange(this.repo, { from, to, tree: tree ?? "" }),
		);
		this.ranges.set(key, reading);
		reading.catch(() => this.ranges.delete(key));
		return reading;
	}

	private async walk(from: KnownPlace, to: string): Promise<NotePlace> {
		const range = await this.range({ from: from.commit, to });
		const places = new Map([[from.commit, from.place]]);
		let last = from.place;
		for (const commit of range.commits) {
			// The range may begin before the note's commit: what does not build on it says nothing.
			if (!commit.parents.some((parent) => places.has(parent))) continue;
			last =
				untouched(commit, places, range) ??
				(await this.after(commit, places, range));
			places.set(commit.id, last);
		}
		return last;
	}

	/** Where the note is after a commit, by where it was in the commit's parents. */
	private async after(
		commit: TrailCommit,
		places: ReadonlyMap<string, NotePlace>,
		range: CommitRange,
	): Promise<NotePlace> {
		const sides = commit.parents.flatMap((parent): ParentSide[] => {
			const place = places.get(parent);
			const changes =
				place && range.changesBetween({ from: parent, to: commit.id });
			return changes
				? [{ parent, place, changes, tree: range.treeOf(parent) }]
				: [];
		});
		const living = sides.filter(({ place }) => place.gone === null);
		const steps: (Step | null)[] = [];
		for (const side of living)
			steps.push(
				await stepOver(this.repo, commit, { path: side.place.path, side }),
			);
		const path = agreedPath(steps, living.length === sides.length);
		if (path) return { path, gone: null };
		return living.length > 0 ? this.lost(living) : this.back(commit, sides);
	}

	/** The note's last version, where the commit took it away or left it unclear which note it is. */
	private async lost(living: readonly ParentSide[]): Promise<NotePlace> {
		for (const side of living) {
			const place = goneFrom(side);
			if (place) return place;
		}
		const [{ place, parent, tree }] = living;
		const { path } = place;
		const blob = (await blobAt(this.repo, { tree, path })) ?? "";
		return { path, gone: { commit: parent, blob } };
	}

	/** A note that was gone, after a commit that may have brought it back. */
	private async back(
		commit: TrailCommit,
		sides: readonly ParentSide[],
	): Promise<NotePlace> {
		for (const side of sides) {
			if (await this.broughtBack(commit, side))
				return { path: side.place.path, gone: null };
		}
		return sides[0].place;
	}

	private async broughtBack(
		commit: TrailCommit,
		{ place: { path, gone }, changes }: ParentSide,
	): Promise<boolean> {
		const added = fileAdded(changes, path);
		if (!gone || !added) return false;
		const start = isServerChange(commit, this.repo.committerEmail)
			? restoredFrom(commit.subject, path)
			: null;
		if (start) return this.isRestored({ ...gone, path }, start);
		return added === gone.blob && this.isKnownByText({ ...gone, path });
	}

	/** Whether what this server restored is the note that was gone, and not another of its name. */
	private async isRestored(
		{ path, commit }: NoteMark,
		start: string,
	): Promise<boolean> {
		const checkpoint = await commitNamed(this.repo, start);
		if (!checkpoint) return false;
		return (
			(await this.isSame(path, { from: checkpoint, to: commit })) ||
			(await this.isSame(path, { from: commit, to: checkpoint }))
		);
	}

	private async isKnownByText({
		path,
		commit,
		blob,
	}: NoteMark & LastVersion): Promise<boolean> {
		const tree = await treeOf(this.repo, commit);
		if (!tree) return false;
		const { own } = await noteBefore(this.repo, tree, { path, blob });
		return hasOwnText(own);
	}
}
