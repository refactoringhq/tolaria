import type { WriterAccess } from "../commitWriters.ts";

/**
 * Whether people who were given only a note may see one image of the vault in it (TOL-659,
 * ADR 0357), and what each version of the note makes of that:
 *
 * - `none`: nobody has put the image into the note, as far as the note goes back. With `hasGuests`,
 *   others than people of the vault wrote in it, and may have hidden an address in what they wrote.
 * - `open`: somebody with the whole vault put it in, in the commits `since`.
 * - `closed`: somebody else wrote its address, or nobody can tell who did. That is for good, so
 *   nothing anybody does to the note later turns a guest's address into a picture.
 */
export type Standing =
	| { readonly kind: "none"; readonly hasGuests: boolean }
	| { readonly kind: "open"; readonly since: ReadonlySet<string> }
	| { readonly kind: "closed" };

/** One version of a note, as far as one image is concerned. */
export interface ImageVersion {
	readonly commit: string;
	/** Who wrote it: people of the vault, guests, both in one save, or nobody knows. */
	readonly by: WriterAccess | "both" | "unclear";
	/** Its text names the image, in whatever form. */
	readonly isMentioned: boolean;
	/** The note shows the image. */
	readonly isShown: boolean;
	/** Where both wrote: the image is one that people of the vault put in. */
	readonly isListed: boolean;
}

export const NONE: Standing = { kind: "none", hasGuests: false };
/** Nobody put it in as far as anybody can see, but guests wrote in the note, or may have. */
export const UNSEEN: Standing = { kind: "none", hasGuests: true };
export const CLOSED: Standing = { kind: "closed" };

/** Whether nobody can see the image in the note, though a guest may have hidden its address there. */
export function mayBeHidden(standing: Standing): boolean {
	return standing.kind === "none" && standing.hasGuests;
}

/** What several versions say together, where a merge or a move brings them together. */
export function joined(standings: readonly Standing[]): Standing {
	if (standings.some(({ kind }) => kind === "closed")) return CLOSED;
	const since = standings.flatMap((standing) =>
		standing.kind === "open" ? [...standing.since] : [],
	);
	if (since.length > 0) return { kind: "open", since: new Set(since) };
	return standings.some(mayBeHidden) ? UNSEEN : NONE;
}

/** Where there is no note any more, only what was closed stays so. Its text may come back. */
export function afterDeletion(before: Standing): Standing {
	return before.kind === "closed" ? CLOSED : UNSEEN;
}

/** Whether people of the vault put the image in with this version, once it is known to be shown. */
function bringsIn({ by, isListed }: ImageVersion): boolean {
	return by === "vault" || (by === "both" && isListed);
}

/** Whether anything depends on `isShown`: finding that out means reading the note as the editor does. */
export function dependsOnShown(
	before: Standing,
	version: ImageVersion,
): boolean {
	return before.kind === "none" && version.isMentioned && bringsIn(version);
}

/** People who were given only the note had a part in it, or may have had. */
function isGuests({ by }: ImageVersion): boolean {
	return by === "note" || by === "unclear";
}

/** What a version makes of an image that nobody had put into the note before. */
function firstStanding(before: Standing, version: ImageVersion): Standing {
	const isOpened = version.isMentioned && version.isShown && bringsIn(version);
	if (isOpened) return { kind: "open", since: new Set([version.commit]) };
	if (version.by === "vault") return before;
	return version.isMentioned ? CLOSED : UNSEEN;
}

export function standingAfter(
	before: Standing,
	version: ImageVersion,
): Standing {
	if (before.kind === "closed") return before;
	if (before.kind === "none") return firstStanding(before, version);
	// A guest who takes the owner's image out may put it back; when the owner does, it is out.
	return version.isMentioned || isGuests(version) ? before : UNSEEN;
}
