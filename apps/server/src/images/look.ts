import type { Authorship } from "../commitWriters.ts";
import type { GitRepo } from "../gitRepo.ts";
import type { CommitWithDiffs } from "../trail/commits.ts";
import type { FileAt } from "./fileVersions.ts";
import {
	dependsOnShown,
	joined,
	type Standing,
	standingAfter,
} from "./imageStanding.ts";
import type { NoteImages } from "./noteImages.ts";

/** What is known of an image in one version of a note. */
export interface Known {
	readonly standing: Standing;
	/** The version's text names the image. */
	readonly isMentioned: boolean;
}

export interface KnownBefore extends Known {
	/** The version's text, or null where the note was deleted. */
	readonly blob: string | null;
}

/** One image in one version of a note, with everything that was known before. */
export interface Look extends FileAt {
	readonly image: string;
	readonly blob: string;
	readonly isMentioned: boolean;
	readonly changed: CommitWithDiffs;
	readonly authorship: Authorship;
	/** The versions this one goes on from. */
	readonly before: readonly KnownBefore[];
}

/** What it takes to find out where an image came from. */
export interface History {
	readonly repo: GitRepo;
	readonly images: NoteImages;
	/** What a note said about an image in an earlier commit. */
	readonly lookBack: (note: FileAt, image: string) => Promise<Known>;
}

export const standingBefore = ({ before }: Look): Standing =>
	joined(before.map(({ standing }) => standing));

/** What becomes of an image when somebody writes the note, by who that was. */
export async function afterWriting(
	{ commit, image, blob, isMentioned, authorship }: Look,
	before: Standing,
	{ images }: History,
): Promise<Standing> {
	const { by } = authorship;
	const isListed = authorship.images.includes(image);
	const version = { commit, by, isMentioned, isListed, isShown: false };
	const isShown =
		dependsOnShown(before, version) && (await images.shown(blob)).has(image);
	return standingAfter(before, { ...version, isShown });
}
