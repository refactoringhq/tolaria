import type { Authorship } from "../commitWriters.ts";
import type { GitRepo } from "../gitRepo.ts";
import type { CommitWithDiffs } from "../trail/commits.ts";
import type { FileAt } from "./fileVersions.ts";
import {
	CLOSED,
	dependsOnShown,
	joined,
	mayBeHidden,
	type Standing,
	standingAfter,
} from "./imageStanding.ts";
import type { NoteImages } from "./noteImages.ts";
import type { Resemblance } from "./resemblance.ts";

/** What is known of an image in one version of a note. */
export interface Known {
	readonly standing: Standing;
	/** The version's text names the image. */
	readonly isMentioned: boolean;
}

/** The same in a version that another one goes on from. */
export interface KnownBefore extends Known, FileAt {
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
	readonly resemblance: Resemblance;
	/** What a note said about an image in an earlier commit. */
	readonly lookBack: (note: FileAt, image: string) => Promise<Known>;
}

export const standingBefore = ({ before }: Look): Standing =>
	joined(before.map(({ standing }) => standing));

/**
 * Whether a guest had hidden the image in one of the versions before: in a form that says nothing,
 * until the editor or this server writes the note anew. Then whoever saves next puts it in unawares.
 */
export async function wasHidden(
	{ before, image }: Pick<Look, "before" | "image">,
	{ images }: History,
): Promise<boolean> {
	const unsaid = before.filter(
		({ isMentioned, standing }) => !isMentioned && mayBeHidden(standing),
	);
	for (const { blob } of unsaid) {
		if (blob && (await images.hides({ blob, image }))) return true;
	}
	return false;
}

/** What becomes of an image when somebody writes the note, by who that was. */
export async function afterWriting(
	look: Look,
	before: Standing,
	history: History,
): Promise<Standing> {
	const { commit, image, blob, isMentioned, authorship } = look;
	const { by } = authorship;
	const isListed = authorship.images.includes(image);
	const version = { commit, by, isMentioned, isListed, isShown: false };
	if (!dependsOnShown(before, version)) return standingAfter(before, version);
	if (await wasHidden(look, history)) return CLOSED;
	const isShown = (await history.images.shown(blob)).has(image);
	return standingAfter(before, { ...version, isShown });
}
