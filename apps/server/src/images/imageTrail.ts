import { BoundedMap } from "../boundedMap.ts";
import { authorshipOf } from "../commitWriters.ts";
import type { GitRepo } from "../gitRepo.ts";
import { type CommitWithDiffs, readDiffs } from "../trail/commits.ts";
import { isServerChange } from "../trail/serverCommits.ts";
import { type FileAt, type FileVersion, FileVersions } from "./fileVersions.ts";
import {
	afterDeletion,
	CLOSED,
	joined,
	NONE,
	type Standing,
} from "./imageStanding.ts";
import type { History, Known, KnownBefore } from "./look.ts";
import type { NoteImages } from "./noteImages.ts";
import { afterOtherCommit } from "./otherCommits.ts";
import { afterOwnCommit } from "./ownCommits.ts";
import { Resemblance } from "./resemblance.ts";

/**
 * Finds out who put an image into a note, from the vault's history (TOL-659, ADR 0357). It goes
 * through the versions of the note from the first one on, and through those of the notes it came
 * from. What it found stays known, so later only the newest versions are looked at.
 */

type KnownImages = ReadonlyMap<string, Known>;

/** The versions of one note, with what is known of the images in each. */
interface Passage {
	readonly path: string;
	readonly images: readonly string[];
	readonly known: Map<string, KnownImages>;
	/** The text of each version, to tell a new one from one that is taken over. */
	readonly blobs: ReadonlyMap<string, string | null>;
	readonly budget: Budget;
}

/** What was read of the versions that are looked at. */
interface Reading {
	readonly commits: ReadonlyMap<string, CommitWithDiffs>;
	readonly named: ReadonlyMap<string, ReadonlySet<string>>;
}

/** How many answers are remembered: one for each image in each version of a note. */
const MAX_KNOWN = 200_000;
/** How many notes one question may read the versions of. */
const MAX_NOTES = 100;

/** A question that leads too far. What was found on the way stays known, so the next one gets further. */
export class TrailTooLong extends Error {}

class Budget {
	private left: number;

	constructor(notes: number) {
		this.left = notes;
	}

	/** One note more has been read, and is known now. */
	spend(): void {
		this.left -= 1;
		if (this.left < 0) throw new TrailTooLong();
	}
}

const NEVER_SEEN: Known = { standing: NONE, isMentioned: false };
const UNKNOWN: Known = { standing: CLOSED, isMentioned: false };

const keyOf = ({ path, commit }: FileAt): string => `${commit} ${path}`;

/** The versions that something unknown leads through, the oldest first. */
function versionsAhead(
	versions: readonly FileVersion[],
	isKnown: (version: FileVersion) => boolean,
): FileVersion[] {
	const wanted = new Set(versions.slice(-1).map(({ id }) => id));
	const ahead: FileVersion[] = [];
	for (const version of [...versions].reverse()) {
		if (!wanted.has(version.id) || isKnown(version)) continue;
		for (const id of version.previous) wanted.add(id);
		ahead.push(version);
	}
	return ahead.reverse();
}

export class ImageTrail {
	private readonly repo: GitRepo;
	private readonly images: NoteImages;
	private readonly resemblance: Resemblance;
	private readonly versions: FileVersions;
	private readonly maxNotes: number;
	private readonly known = new BoundedMap<KnownImages>(
		MAX_KNOWN,
		({ size }) => size,
	);
	private readonly last = new Map<string, Promise<unknown>>();

	constructor(repo: GitRepo, images: NoteImages, maxNotes = MAX_NOTES) {
		this.repo = repo;
		this.images = images;
		this.maxNotes = maxNotes;
		this.versions = new FileVersions(repo);
		this.resemblance = new Resemblance(repo);
	}

	/**
	 * How each of the images stands in the note. One question about a note at a time: they often
	 * ask the same. Those about other notes don't wait for it.
	 */
	standings(
		note: FileAt,
		images: readonly string[],
	): Promise<ReadonlyMap<string, Standing>> {
		const { path } = note;
		const before = this.last.get(path) ?? Promise.resolve();
		const answer = before.then(() => this.read(note, images));
		const done = answer
			.catch(() => undefined)
			.then(() => {
				if (this.last.get(path) === done) this.last.delete(path);
			});
		this.last.set(path, done);
		return answer;
	}

	private async read(
		note: FileAt,
		images: readonly string[],
	): Promise<ReadonlyMap<string, Standing>> {
		const known = await this.follow(note, images, new Budget(this.maxNotes));
		return new Map(
			[...known].map(([image, { standing }]) => [image, standing]),
		);
	}

	/** What is known of the images in the note at a path in a commit. */
	private async follow(
		note: FileAt,
		images: readonly string[],
		budget: Budget,
	): Promise<KnownImages> {
		const { path } = note;
		const versions = await this.versions.upTo(note);
		const passage: Passage = {
			path,
			images,
			budget,
			known: new Map(versions.flatMap(({ id }) => this.recall(path, id))),
			blobs: new Map(versions.map(({ id, blob }) => [id, blob])),
		};
		const ahead = versionsAhead(versions, ({ id }) => {
			const known = passage.known.get(id);
			return images.every((image) => known?.has(image));
		});
		if (ahead.length > 0) await this.goThrough(ahead, passage);
		const last = versions.at(-1)?.id ?? "";
		const known = passage.known.get(last);
		return new Map(
			images.map((image) => [image, known?.get(image) ?? NEVER_SEEN]),
		);
	}

	private recall(path: string, commit: string): [string, KnownImages][] {
		const known = this.known.get(keyOf({ path, commit }));
		return known ? [[commit, known]] : [];
	}

	private async goThrough(
		ahead: readonly FileVersion[],
		passage: Passage,
	): Promise<void> {
		const { path, images, known, budget } = passage;
		const reading = {
			commits: await readDiffs(
				this.repo,
				ahead.map(({ id }) => id),
			),
			named: await this.images.named(
				ahead.flatMap(({ blob }) => (blob ? [blob] : [])),
				images,
			),
		};
		for (const version of ahead) {
			const found = new Map(known.get(version.id));
			for (const image of images)
				found.set(image, await this.after(version, image, passage, reading));
			known.set(version.id, found);
			this.known.set(keyOf({ path, commit: version.id }), found);
		}
		budget.spend();
	}

	private async after(
		version: FileVersion,
		image: string,
		passage: Passage,
		{ commits, named }: Reading,
	): Promise<Known> {
		const { path } = passage;
		const { id: commit, blob, previous } = version;
		const before = previous.map((id): KnownBefore => {
			const known = passage.known.get(id)?.get(image) ?? UNKNOWN;
			const text = passage.blobs.get(id) ?? null;
			return { ...known, path, commit: id, blob: text };
		});
		const standing = joined(before.map((entry) => entry.standing));
		if (blob === null)
			return { standing: afterDeletion(standing), isMentioned: false };
		// A text that is taken over as it was says nothing new, whoever took it over.
		const same = before.find((entry) => entry.blob === blob);
		if (same) return { standing, isMentioned: same.isMentioned };
		const changed = commits.get(commit);
		if (!changed) return UNKNOWN;
		const server = this.repo.committerEmail;
		const isMentioned = named.get(blob)?.has(image) ?? true;
		const look = {
			...{ path, commit, image, blob, isMentioned, before },
			changed,
			authorship: authorshipOf(version, server),
		};
		const judge = isServerChange(changed, server)
			? afterOwnCommit
			: afterOtherCommit;
		const history = this.historyFor(passage.budget);
		return { isMentioned, standing: await judge(look, history) };
	}

	private historyFor(budget: Budget): History {
		return {
			repo: this.repo,
			images: this.images,
			resemblance: this.resemblance,
			lookBack: async (note, image) => {
				const known = await this.follow(note, [image], budget);
				return known.get(image) ?? UNKNOWN;
			},
		};
	}
}
