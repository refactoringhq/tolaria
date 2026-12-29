import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import type { VaultPath } from "../paths.ts";
import {
	blobAt,
	buildsOn,
	type CommitRange,
	commitNamed,
	readRange,
	type Span,
	type TrailCommit,
	treeOf,
} from "./commits.ts";
import { hasOwnText } from "./noteText.ts";
import {
	isAt,
	type KnownPlace,
	lastMark,
	type NoteMark,
	type NotePlace,
} from "./places.ts";
import { isServerChange, restoredFrom } from "./serverCommits.ts";
import { noteBefore, type Side, type Step, stepOver } from "./steps.ts";

/** One parent of a commit in which the note's place is known. */
interface ParentSide extends Side {
	readonly parent: string;
	readonly place: NotePlace;
}

/** A note being followed over some commits, and where it was after each of them. */
interface Walk {
	readonly from: KnownPlace;
	readonly range: CommitRange;
	readonly places: Map<string, NotePlace>;
}

/** A version of a note by its path and the start of the commit's id. */
interface NamedVersion {
	readonly path: VaultPath;
	readonly version: string;
}

const MAX_RANGES = 8;
const MAX_FACTS = 20_000;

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
	{ places, range }: Walk,
): NotePlace | null {
	const [parent = ""] = parents;
	const place = places.get(parent);
	if (!place || parents.length > 1) return null;
	const changes = range.changesBetween({ from: parent, to: id });
	return changes.some(({ path }) => path === place.path) ? null : place;
}

function sidesOf(
	{ id, parents }: TrailCommit,
	{ places, range }: Walk,
): ParentSide[] {
	return parents.flatMap((parent) => {
		const place = places.get(parent);
		if (!place) return [];
		const changes = range.changesBetween({ from: parent, to: id });
		return [{ parent, place, changes, tree: range.treeOf(parent) }];
	});
}

/** The note as it was before the commit that took it away. */
function goneFrom({ place, parent, changes }: ParentSide): NotePlace | null {
	const blob = changes.find(({ path }) => path === place.path)?.before;
	return blob ? { path: place.path, gone: { commit: parent, blob } } : null;
}

/** What was found out before, or is being found out; a failure is forgotten. */
function remembered<V>(
	facts: BoundedMap<Promise<V>>,
	key: string,
	find: () => Promise<V>,
): Promise<V> {
	const known = facts.get(key);
	if (known) return known;
	const finding = find();
	facts.set(key, finding);
	finding.catch(() => facts.delete(key));
	return finding;
}

/**
 * Follows notes from one commit to another. What a commit did to the note at a path is the same
 * for everybody who comes by, and never changes: it is looked at once.
 */
export class Walks {
	private readonly repo: GitRepo;
	/** Notes are often followed together, over the same commits. */
	private readonly ranges = new BoundedMap<Promise<CommitRange>>(MAX_RANGES);
	private readonly steps = new BoundedMap<Promise<Step | null>>(MAX_FACTS);
	/** Whether one mark leads to another, and whether a note can be known by its text. */
	private readonly answers = new BoundedMap<Promise<boolean>>(MAX_FACTS);
	/** The full ids of the commits that restores name by their start. */
	private readonly versions = new BoundedMap<string>(MAX_FACTS);

	constructor(repo: GitRepo) {
		this.repo = repo;
	}

	/** Where to begin; null when the vault does not have the commit, or not the note in it. */
	async startOf({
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

	/** Where the note is in the commit `to`. */
	async walk(from: KnownPlace, to: string): Promise<NotePlace> {
		if (from.commit === to) return from.place;
		const range = await this.range({ from: from.commit, to });
		const walk = { from, range, places: new Map([[from.commit, from.place]]) };
		let last = from.place;
		for (const commit of range.commits) {
			// The range may begin before the note's commit: what does not build on it says nothing.
			if (!commit.parents.some((parent) => walk.places.has(parent))) continue;
			last = untouched(commit, walk) ?? (await this.after(commit, walk));
			walk.places.set(commit.id, last);
		}
		return last;
	}

	private async range(span: Span): Promise<CommitRange> {
		for (const [key, reading] of this.ranges) {
			if (key.endsWith(` ${span.to}`) && (await reading).has(span.from))
				return reading;
		}
		return remembered(this.ranges, `${span.from} ${span.to}`, async () => {
			const tree = await treeOf(this.repo, span.from);
			return readRange(this.repo, { ...span, tree: tree ?? "" });
		});
	}

	/** Where the note is after a commit, by where it was in the commit's parents. */
	private async after(commit: TrailCommit, walk: Walk): Promise<NotePlace> {
		const sides = sidesOf(commit, walk);
		const living = sides.filter(({ place }) => place.gone === null);
		const steps: (Step | null)[] = [];
		for (const side of living)
			steps.push(await this.stepOf(commit, side, walk));
		const path = agreedPath(steps, living.length === sides.length);
		if (path) return { path, gone: null };
		return living.length > 0
			? this.lost(living)
			: this.back(commit, sides, walk);
	}

	/** What a commit did to the living note of one of its sides. */
	private async stepOf(
		commit: TrailCommit,
		side: ParentSide,
		walk: Walk,
	): Promise<Step | null> {
		const { path } = side.place;
		const version = this.restoredBy(commit, path);
		if (version === null)
			return remembered(this.steps, `${commit.id} ${side.parent} ${path}`, () =>
				stepOver(this.repo, commit, { path, side }),
			);
		// Another note may have had this name before: then that one is back, and not this one.
		const isOwn = await this.isOwnVersion({ path, version }, walk);
		return isOwn ? { path, sure: true } : null;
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
		walk: Walk,
	): Promise<NotePlace> {
		for (const side of sides) {
			if (await this.broughtBack(commit, side, walk))
				return { path: side.place.path, gone: null };
		}
		return sides[0].place;
	}

	private async broughtBack(
		commit: TrailCommit,
		{ place, changes }: ParentSide,
		walk: Walk,
	): Promise<boolean> {
		const { path, gone } = place;
		const change = changes.find((entry) => entry.path === path);
		const version = this.restoredBy(commit, path);
		if (version !== null) return this.isOwnVersion({ path, version }, walk);
		if (!gone || change?.after !== gone.blob) return false;
		// Who writes this text into another note on the web goes on with that note.
		const isWrittenOver = change.before !== null && this.isByServer(commit);
		return !isWrittenOver && this.isKnownByText({ ...gone, path });
	}

	private isByServer(commit: TrailCommit): boolean {
		return isServerChange(commit, this.repo.committerEmail);
	}

	/** The start of the commit's id from which this server restored what is at a path. */
	private restoredBy(commit: TrailCommit, path: string): string | null {
		return this.isByServer(commit) ? restoredFrom(commit.subject, path) : null;
	}

	/** Whether what was at a path in an earlier commit is the note that is being followed. */
	private async isOwnVersion(
		{ path, version }: NamedVersion,
		{ from, places }: Walk,
	): Promise<boolean> {
		for (const [id, place] of places) {
			if (id.startsWith(version)) return isAt(place, path);
		}
		const commit = await this.commitOf(version);
		if (!commit) return false;
		const [asked, start] = [{ path, commit }, lastMark(from)];
		return (
			(await this.leadsTo(asked, start)) || (await this.leadsTo(start, asked))
		);
	}

	/** A commit that is not there yet may come with the next pull, so only an id is kept. */
	private async commitOf(version: string): Promise<string | null> {
		const known = this.versions.get(version);
		if (known) return known;
		const commit = await commitNamed(this.repo, version);
		if (commit) this.versions.set(version, commit);
		return commit;
	}

	/** Whether the note at one mark is the one at another. */
	private leadsTo(from: NoteMark, to: NoteMark): Promise<boolean> {
		return remembered(this.answers, JSON.stringify([from, to]), async () => {
			const span = { from: from.commit, to: to.commit };
			if (!(await buildsOn(this.repo, span))) return false;
			const start = await this.startOf(from);
			return start !== null && isAt(await this.walk(start, to.commit), to.path);
		});
	}

	/** Whether a note that is gone had enough text of its own to be recognized. */
	private isKnownByText(
		mark: NoteMark & { readonly blob: string },
	): Promise<boolean> {
		return remembered(this.answers, JSON.stringify(mark), async () => {
			const tree = await treeOf(this.repo, mark.commit);
			return (
				tree !== null && hasOwnText(await noteBefore(this.repo, tree, mark))
			);
		});
	}
}
