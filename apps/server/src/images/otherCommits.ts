import { attachmentImageType } from "../../../../packages/protocol/src/attachmentImages.ts";
import { isNote } from "../paths.ts";
import type { ParentDiff } from "../trail/commits.ts";
import type { FileAt } from "./fileVersions.ts";
import { hasStayed, lastThere } from "./imageFiles.ts";
import {
	CLOSED,
	joined,
	mayBeHidden,
	type Standing,
	UNSEEN,
} from "./imageStanding.ts";
import {
	afterWriting,
	type History,
	type KnownBefore,
	type Look,
	standingBefore,
	wasHidden,
} from "./look.ts";

/**
 * What a commit made elsewhere does to an image in a note: on the desktop, with git, or where
 * this server joined two histories. It may have renamed notes and images, and moved text from
 * one note into another, without a word about it. So an address that a guest wrote counts as the
 * guest's in every note of the commit that it could have come to.
 */

/** A new note that resembles a removed one this much is that note, renamed and changed. */
const MOSTLY_THE_SAME = 0.5;

/** A note before the commit, which took it away or changed it. */
interface Source extends FileAt {
	readonly blob: string;
	readonly isRemoved: boolean;
}

/** An image in a note before the commit. */
interface Former {
	readonly note: FileAt;
	readonly image: string;
	/** The last commit that may have put another file in the image's place, or taken it away. */
	readonly until: string;
}

function notesIn({ parent, changes }: ParentDiff): Source[] {
	return changes.flatMap(({ path, before, after }) =>
		before && isNote(path)
			? [{ path, commit: parent, blob: before, isRemoved: after === null }]
			: [],
	);
}

function otherNotes({ path, changed }: Look): Source[] {
	return changed.diffs.flatMap(notesIn).filter((note) => note.path !== path);
}

/** Those this version resembles at least as much as the versions before it, if there were any. */
async function alike(
	{ blob, before }: Look,
	sources: readonly Source[],
	{ resemblance }: History,
): Promise<Source[]> {
	if (sources.length === 0) return [];
	const own = before.flatMap((version) => version.blob ?? []);
	const others = [...own, ...sources.map((source) => source.blob)];
	const found = await resemblance.of(blob, others);
	const closest = Math.max(0, ...own.map((text) => found.get(text) ?? 0));
	return sources.filter((source) => (found.get(source.blob) ?? 1) >= closest);
}

/** Whether guests didn't get to see an image in a note, though the note named it. */
async function wasClosed(
	{ note, image, until }: Former,
	{ repo, lookBack }: History,
): Promise<boolean> {
	const { standing } = await lookBack(note, image);
	if (standing.kind !== "open") return standing.kind === "closed";
	const file = await lastThere(repo, { path: image, commit: until });
	return file !== null && !(await hasStayed(repo, file, standing.since));
}

async function isAnyClosed(
	former: readonly Former[],
	history: History,
): Promise<boolean> {
	for (const one of former) {
		if (await wasClosed(one, history)) return true;
	}
	return false;
}

/** Whether the image was closed in a note that this version may have its address from. */
async function comesFromClosed(
	look: Look,
	sources: readonly Source[],
	history: History,
): Promise<boolean> {
	const { image, before } = look;
	const named = await history.images.named(
		sources.map(({ blob }) => blob),
		[image],
	);
	const naming = sources.filter(({ blob }) => named.get(blob)?.has(image));
	// An image that was open in the note already has its address from there, if it is still that note.
	const isKept = before.some(
		({ standing, isMentioned }) => isMentioned && standing.kind === "open",
	);
	const possible = isKept ? await alike(look, naming, history) : naming;
	return isAnyClosed(
		possible.map((note) => ({ note, image, until: note.commit })),
		history,
	);
}

/** The images that the commit took away, in each note that this version may have been before. */
async function removedImages(
	look: Look,
	diff: ParentDiff,
	history: History,
): Promise<Former[]> {
	const removed = diff.changes
		.filter(({ path, after }) => after === null && attachmentImageType(path))
		.map(({ path }) => path);
	const notes = removed.length > 0 ? notesIn(diff) : [];
	const named = await history.images.named(
		notes.map(({ blob }) => blob),
		removed,
	);
	const naming = notes.filter(({ blob }) => named.get(blob)?.size);
	const isSure = ({ path, isRemoved }: Source): boolean =>
		isRemoved || path === look.path;
	const unsure = naming.filter((note) => !isSure(note));
	const possible = [
		...naming.filter(isSure),
		...(await alike(look, unsure, history)),
	];
	return possible.flatMap((note) =>
		[...(named.get(note.blob) ?? [])].map((image) => ({
			note,
			image,
			until: note.commit,
		})),
	);
}

/** The images that were in the note after a guest had written in it, and are not any more. */
async function lostImages(
	{ blob, before, commit }: Look,
	{ images }: History,
): Promise<Former[]> {
	const now = await images.shown(blob);
	const former: Former[] = [];
	for (const note of before) {
		if (!note.blob || !mayBeHidden(note.standing)) continue;
		const lost = [...(await images.shown(note.blob))].filter(
			(image) => !now.has(image),
		);
		former.push(...lost.map((image) => ({ note, image, until: commit })));
	}
	return former;
}

/**
 * Whether this may be a picture that had another name before, and was closed under that. Its
 * file was renamed in this commit or in another one: then only the address in the note changed.
 */
async function hadClosedName(look: Look, history: History): Promise<boolean> {
	const former = await lostImages(look, history);
	for (const diff of look.changed.diffs)
		former.push(...(await removedImages(look, diff, history)));
	return isAnyClosed(former, history);
}

/** What a note that is new at its path was before, if this commit renamed it and changed its text. */
async function formerSelves(
	{ blob, image, before }: Look,
	sources: readonly Source[],
	{ resemblance, lookBack }: History,
): Promise<KnownBefore[]> {
	const isNew = before.every((version) => version.blob === null);
	const removed = sources.filter(({ isRemoved }) => isNew && isRemoved);
	const found = await resemblance.of(
		blob,
		removed.map((note) => note.blob),
	);
	const selves: KnownBefore[] = [];
	for (const note of removed) {
		if ((found.get(note.blob) ?? 1) < MOSTLY_THE_SAME) continue;
		selves.push({ ...note, ...(await lookBack(note, image)) });
	}
	return selves;
}

/** Whether an image that the commit brings into the note may have been there: as one a guest put in. */
async function mayBeGuests(
	look: Look,
	sources: readonly Source[],
	history: History,
): Promise<boolean> {
	const selves = await formerSelves(look, sources, history);
	if (selves.some(({ standing }) => standing.kind === "open")) return false;
	const whole = { ...look, before: [...look.before, ...selves] };
	return (
		(await wasHidden(whole, history)) || (await hadClosedName(whole, history))
	);
}

async function afterMove(
	{ image }: Look,
	sources: readonly Source[],
	{ lookBack }: History,
): Promise<Standing> {
	const standings: Standing[] = [];
	for (const source of sources)
		standings.push((await lookBack(source, image)).standing);
	return joined(standings);
}

async function afterChange(
	look: Look,
	sources: readonly Source[],
	history: History,
): Promise<Standing> {
	if (look.isMentioned && (await comesFromClosed(look, sources, history)))
		return CLOSED;
	// Something of a note that is gone may be in this one now, and guests may have written that.
	const isMixed = sources.some(({ isRemoved }) => isRemoved);
	const before = joined([standingBefore(look), ...(isMixed ? [UNSEEN] : [])]);
	return afterWriting(look, before, history);
}

export async function afterOtherCommit(
	look: Look,
	history: History,
): Promise<Standing> {
	const before = standingBefore(look);
	// For good: also when the text of another note takes the place of this one's.
	if (before.kind === "closed") return CLOSED;
	const sources = otherNotes(look);
	const moved = sources.filter(({ blob }) => blob === look.blob);
	const isMoved = moved.length > 0;
	const after = isMoved
		? await afterMove(look, moved, history)
		: await afterChange(look, sources, history);
	const isNew = after.kind === "open" && before.kind !== "open";
	const isOnlyRenamed =
		isMoved && look.before.every(({ blob }) => blob === null);
	if (!isNew || isOnlyRenamed) return after;
	return (await mayBeGuests(look, sources, history)) ? CLOSED : after;
}
