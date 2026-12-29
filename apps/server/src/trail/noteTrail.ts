import { BoundedMap } from "../boundedMap.ts";
import type { GitRepo } from "../gitRepo.ts";
import type { VaultPath } from "../paths.ts";
import { blobAt, commitsSince, firstChange, lastChange } from "./commits.ts";
import {
	isAt,
	type KnownPlace,
	type NoteMark,
	type NotePlace,
} from "./places.ts";
import { Walks } from "./walks.ts";

/**
 * Following one note through the vault's history (ADR 0356). A share names a note by where it
 * was in one commit, which stays true whatever happens later. Git knows files, not notes: this
 * finds the note again after renames and moves, and never takes another note for it. When it
 * cannot be sure, the note counts as gone.
 */

export type { NoteMark, NotePlace } from "./places.ts";

const MAX_KNOWN = 5000;
const DAY_MS = 24 * 60 * 60 * 1000;

const keyOf = ({ path, commit, goneBy = "" }: NoteMark): string =>
	`${commit} ${goneBy} ${path}`;

export class NoteTrail {
	private readonly repo: GitRepo;
	private readonly walks: Walks;
	/** Where each note was last found, so that only the commits since then are looked at. */
	private readonly known = new BoundedMap<KnownPlace>(MAX_KNOWN);
	/** Notes being followed: a second request for one goes on where the first ended. */
	private readonly running = new Map<string, Promise<unknown>>();

	constructor(repo: GitRepo) {
		this.repo = repo;
		this.walks = new Walks(repo);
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
		return place !== null && isAt(place, mark.path);
	}

	/**
	 * Whether the note that is at `path` now is the only one that can have been meant there at a
	 * time (ms). Clocks differ, so it has to be the only one there in the day before that time, too.
	 */
	async isHereSince(path: VaultPath, time: number): Promise<boolean> {
		const dayBefore = { path, time: time - DAY_MS };
		const last = await lastChange(this.repo, dayBefore);
		const wasThere = last && (await blobAt(this.repo, { tree: last, path }));
		const commit = wasThere
			? last
			: await firstChange(this.repo, last, { path, time });
		return commit !== null && this.isHere({ path, commit });
	}

	/** How far the vault has gone on from a commit; null when it does not build on it any more. */
	commitsSince(commit: string): Promise<number | null> {
		return commitsSince(this.repo, commit);
	}

	private async follow(key: string, mark: NoteMark): Promise<NotePlace | null> {
		const from = this.known.get(key) ?? (await this.walks.startOf(mark));
		if (!from) return null;
		const commit = await this.repo.head();
		const place = await this.walks.walk(from, commit);
		this.known.set(key, { commit, place });
		return place;
	}
}
