import { blobAt, commitNamed } from "../trail/commits.ts";
import { isRename, restoredFrom, saysMoved } from "../trail/serverCommits.ts";
import { CLOSED, type Standing } from "./imageStanding.ts";
import {
	afterWriting,
	type History,
	type Known,
	type Look,
	standingBefore,
} from "./look.ts";

/**
 * What the commits of this server do to an image in a note. Each does one thing and says so in
 * its first line, so nothing has to be guessed.
 */

const UNKNOWN: Known = { standing: CLOSED, isMentioned: false };

/** What was known of the image where the note was before this commit. */
async function beforeRename(
	{ path, image, before, changed }: Look,
	{ lookBack }: History,
): Promise<Known> {
	const inPlace = before.find(({ blob }) => blob !== null);
	if (inPlace) return inPlace;
	for (const { parent, changes } of changed.diffs) {
		const from = changes
			.filter((change) => change.before !== null && change.after === null)
			.find((change) => saysMoved(changed.subject, change.path, path));
		if (from) return lookBack({ path: from.path, commit: parent }, image);
	}
	return UNKNOWN;
}

/** A rename takes the images along. It never brings one in, whatever it did to the text. */
async function afterRename(look: Look, history: History): Promise<Standing> {
	const before = await beforeRename(look, history);
	return look.isMentioned && !before.isMentioned ? CLOSED : before.standing;
}

/** A restored version has the images it had, but none that was closed since. */
async function afterRestore(
	look: Look,
	start: string,
	{ repo, lookBack }: History,
): Promise<Standing> {
	const { path, image, blob } = look;
	const before = standingBefore(look);
	if (before.kind === "closed") return before;
	const commit = await commitNamed(repo, start);
	if (!commit || (await blobAt(repo, { tree: commit, path })) !== blob)
		return CLOSED;
	return (await lookBack({ path, commit }, image)).standing;
}

export function afterOwnCommit(
	look: Look,
	history: History,
): Promise<Standing> {
	const { subject } = look.changed;
	if (isRename(subject)) return afterRename(look, history);
	const start = restoredFrom(subject, look.path);
	// What a guest restores is what a guest wrote: it brings back nothing the owner took out.
	return start && look.authorship.by === "vault"
		? afterRestore(look, start, history)
		: afterWriting(look, standingBefore(look), history);
}
