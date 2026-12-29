import { attachmentImageType } from "../../../../packages/protocol/src/attachmentImages.ts";
import { readBlobsInBatches } from "../blobs.ts";
import { isNote } from "../paths.ts";
import type { ParentDiff } from "../trail/commits.ts";
import { likeness, noteTextOf } from "../trail/noteText.ts";
import type { FileAt } from "./fileVersions.ts";
import { hasStayed } from "./imageFiles.ts";
import { CLOSED, joined, type Standing } from "./imageStanding.ts";
import {
	afterWriting,
	type History,
	type Look,
	standingBefore,
} from "./look.ts";

/**
 * What a commit made elsewhere does to an image in a note: on the desktop, with git, or where
 * this server joined two histories. It may have renamed notes and images, and moved text from
 * one note into another, without a word about it. So an address that a guest wrote counts as the
 * guest's in every note of the commit that it could have come to.
 */

/** A note before the commit, which took it away or changed it. */
interface Source extends FileAt {
	readonly blob: string;
	readonly isRemoved: boolean;
}

/** An image in a note before the commit. */
interface Former {
	readonly note: FileAt;
	readonly image: string;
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

/** How much each of the texts resembles this version. One that is too long could be any. */
async function resemblances(
	{ blob }: Look,
	blobs: readonly string[],
	{ repo, images }: History,
): Promise<ReadonlyMap<string, number>> {
	const text = noteTextOf(await images.text(blob));
	const found = new Map<string, number>();
	for await (const texts of readBlobsInBatches(repo, blobs)) {
		for (const [other, content] of texts)
			found.set(
				other,
				content === null ? 1 : likeness(text, noteTextOf(content)),
			);
	}
	return found;
}

/** Those this version resembles at least as much as the versions before it, if there were any. */
async function alike(
	look: Look,
	sources: readonly Source[],
	history: History,
): Promise<Source[]> {
	if (sources.length === 0) return [];
	const own = look.before.flatMap(({ blob }) => (blob ? [blob] : []));
	const blobs = [...own, ...sources.map(({ blob }) => blob)];
	const found = await resemblances(look, blobs, history);
	const closest = Math.max(0, ...own.map((blob) => found.get(blob) ?? 0));
	return sources.filter(({ blob }) => (found.get(blob) ?? 1) >= closest);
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
	for (const source of possible) {
		const { standing } = await history.lookBack(source, image);
		if (standing.kind === "closed") return true;
	}
	return false;
}

/** The images that the commit took away, in each note that this version may have been before. */
async function formerImages(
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
		[...(named.get(note.blob) ?? [])].map((image) => ({ note, image })),
	);
}

async function wasClosed(
	{ note, image }: Former,
	{ repo, lookBack }: History,
): Promise<boolean> {
	const { standing } = await lookBack(note, image);
	if (standing.kind !== "open") return standing.kind === "closed";
	const file = { path: image, commit: note.commit };
	return !(await hasStayed(repo, file, standing.since));
}

/** Whether this may be a picture that had another name before, and was closed under that. */
async function hadClosedName(look: Look, history: History): Promise<boolean> {
	for (const diff of look.changed.diffs) {
		for (const former of await formerImages(look, diff, history)) {
			if (await wasClosed(former, history)) return true;
		}
	}
	return false;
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

export async function afterOtherCommit(
	look: Look,
	history: History,
): Promise<Standing> {
	const sources = otherNotes(look);
	const moved = sources.filter(({ blob }) => blob === look.blob);
	if (moved.length > 0) return afterMove(look, moved, history);
	const isClosed =
		look.isMentioned && (await comesFromClosed(look, sources, history));
	const before = isClosed ? CLOSED : standingBefore(look);
	const after = await afterWriting(look, before, history);
	const isNew = after.kind === "open" && before.kind !== "open";
	return isNew && (await hadClosedName(look, history)) ? CLOSED : after;
}
