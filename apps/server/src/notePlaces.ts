import {
	NOTE_PLACES_MAX,
	type NotePlaceAnswer,
	type NotePlaceQuery,
} from "../../../packages/protocol/src/index.ts";
import { isCommitId } from "./commitId.ts";
import { VaultError } from "./errors.ts";
import { visibleNote } from "./paths.ts";
import { invalidRequest, isRecord } from "./requestBody.ts";
import type { NotePlace } from "./trail/noteTrail.ts";
import type { Vault } from "./vault.ts";
import type { VaultIndex } from "./vaultIndex.ts";

/**
 * Where shared notes are now (protocol 1.14, ADR 0356). A share is a path and a commit in which
 * its note was there. Whoever keeps the shares asks here what has become of the notes, and keeps
 * each answer in place of the question: it is true for good, so asking late, twice or in another
 * order does no harm.
 */

/** How often it pushes and looks again while others go on writing to the vault. */
const MAX_ROUNDS = 4;
/** From here on a share gets a newer commit, although its note is where it was. */
const MAX_COMMITS_BEHIND = 200;

interface Found {
	readonly question: NotePlaceQuery;
	/** Null when the vault does not know the note. */
	readonly place: NotePlace | null;
}

function commitId(value: unknown, name: string): string | undefined {
	if (value === undefined || isCommitId(value)) return value;
	throw invalidRequest(`${name} must be a commit id`);
}

function moment(value: unknown): number | undefined {
	if (value === undefined || Number.isSafeInteger(value))
		return value as number | undefined;
	throw invalidRequest("since must be a time in milliseconds");
}

function questionOf(value: unknown): NotePlaceQuery {
	if (!isRecord(value) || typeof value.path !== "string")
		throw invalidRequest("each note needs its path");
	return {
		path: value.path,
		at: commitId(value.at, "at"),
		since: moment(value.since),
		goneBy: commitId(value.goneBy, "goneBy"),
	};
}

/** The questions of a request's body. */
export function placeQuestions(notes: unknown): NotePlaceQuery[] {
	if (Array.isArray(notes) && notes.length <= NOTE_PLACES_MAX)
		return notes.map(questionOf);
	throw invalidRequest(`notes must be a list of up to ${NOTE_PLACES_MAX}`);
}

/** Whether a note is gone in another way than the question says, or back. */
function isOtherwiseGone({ at, goneBy }: NotePlaceQuery, { gone }: NotePlace) {
	if (!gone) return goneBy !== undefined;
	return goneBy === undefined || gone.commit !== at;
}

/** Whether the answer says something else than the question did. */
function isNews({ question, place }: Found): boolean {
	if (!place) return false;
	if (place.path !== question.path || question.at === undefined) return true;
	return isOtherwiseGone(question, place);
}

type Titles = ReadonlyMap<string, string>;

/** The answer that leaves a share as it is. */
function asAsked({ question, place }: Found, titles: Titles): NotePlaceAnswer {
	const { path, at, goneBy } = question;
	if (!place) return { path };
	return { path, at, goneBy, title: place.gone ? undefined : titles.get(path) };
}

/** The answer that names the note in the vault's last commit, or as gone by it. */
function asOf(
	head: string,
	{ question, place }: Found,
	titles: Titles,
): NotePlaceAnswer {
	if (!place) return { path: question.path };
	const { path, gone } = place;
	if (gone) return { path, at: gone.commit, goneBy: head };
	return { path, at: head, title: titles.get(path) };
}

export class NotePlaces {
	private readonly vault: Vault;
	private readonly index: VaultIndex;

	constructor(vault: Vault, index: VaultIndex) {
		this.vault = vault;
		this.index = index;
	}

	async answers(
		questions: readonly NotePlaceQuery[],
	): Promise<NotePlaceAnswer[]> {
		for (let round = 0; round < MAX_ROUNDS; round++) {
			if (round > 0) await this.vault.syncNow();
			// What it takes from the history is read before the vault is held.
			await this.findAll(questions);
			const answers = await this.vault.unchanged(() => this.settled(questions));
			if (answers) return answers;
		}
		throw new VaultError(
			503,
			"remote_unavailable",
			"the git remote does not have the vault's last changes yet",
		);
	}

	/**
	 * The answers for the vault as it is. Null when they need a commit that the remote does not
	 * have: it could be lost with this server, and a share that names it would be, too.
	 */
	private async settled(
		questions: readonly NotePlaceQuery[],
	): Promise<NotePlaceAnswer[] | null> {
		const found = await this.findAll(questions);
		const titles = this.titles();
		if (await this.isUpToDate(found))
			return found.map((entry) => asAsked(entry, titles));
		const head = await this.vault.pushedHead();
		if (head === null) return null;
		return found.map((entry) => asOf(head, entry, titles));
	}

	private titles(): Titles {
		const { entries } = this.index.getAll();
		return new Map(entries.map(({ path, title }) => [path, title]));
	}

	private async findAll(
		questions: readonly NotePlaceQuery[],
	): Promise<Found[]> {
		const found: Found[] = [];
		for (const question of questions)
			found.push({ question, place: await this.find(question) });
		return found;
	}

	private async find({
		path: asked,
		at,
		since,
		goneBy,
	}: NotePlaceQuery): Promise<NotePlace | null> {
		const path = visibleNote(asked);
		if (!path) return null;
		const { trail } = this.vault;
		if (at !== undefined) return trail.place({ path, commit: at, goneBy });
		if (since === undefined)
			return trail.place({ path, commit: await this.vault.head() });
		return (await trail.isHereSince(path, since)) ? { path, gone: null } : null;
	}

	/**
	 * Whether all the shares can stay as they are. When one gets a new commit, all of them do:
	 * access tickets stay short, and the way to today is the same for every note.
	 */
	private async isUpToDate(found: readonly Found[]): Promise<boolean> {
		if (found.some(isNews)) return false;
		const known = found.filter(({ place }) => place !== null);
		const commits = new Set(
			known.map(({ question: { at, goneBy } }) => goneBy ?? at),
		);
		const [commit] = commits;
		if (commit === undefined) return true;
		const behind = await this.vault.trail.commitsSince(commit);
		return (
			commits.size === 1 && behind !== null && behind <= MAX_COMMITS_BEHIND
		);
	}
}
