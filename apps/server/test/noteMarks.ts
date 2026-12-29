import { vaultPath } from "../src/paths.ts";
import type { NoteMark } from "../src/trail/noteTrail.ts";
import type { GitVault } from "./gitVault.ts";

/** Notes for the tests that follow one through the vault's history. */
export const TRIP = `# Trip to Norway

We take the night train from Oslo to Bergen on the fourth of June.
Anna books the cabin by the fjord, and Paul brings the boat.
On the last evening everybody cooks one dish from home.
The way back goes over the mountains, with a stop at the glacier.
`;
export const SALARIES = `# Salaries

Everything in this table is confidential and stays with the two founders.
Maria moves to the senior level in March, with a raise of eight percent.
Two open positions wait for the budget of the second quarter.
`;

/** One of many notes that were made from the same template. */
export const meeting = ({
	name,
	own = "",
}: {
	name: string;
	own?: string;
}): string =>
	`---\ntype: Meeting\n---\n# ${name}\n\n## Who is there and who is missing today\n\n## What we decided and what comes next\n\n## Open questions for the next meeting\n${own}`;

/** The note at `path` as a share names it: by the vault's current commit. */
export async function markOf(there: GitVault, path: string): Promise<NoteMark> {
	return { path: vaultPath(path), commit: await there.head() };
}

/** Where a note is now, for reading: its path, or that it is gone and where it last was. */
export async function placeOf(
	there: GitVault,
	note: NoteMark,
): Promise<string> {
	const place = await there.vault.trail.place(note);
	if (!place) return "unknown";
	return place.gone ? `gone from ${place.path}` : place.path;
}

/** Restores the version of a mark through this server, also over another note. */
export async function bringBack(
	{ vault }: GitVault,
	{ path, commit }: NoteMark,
): Promise<void> {
	const existing = await vault.read(path).catch(() => null);
	await vault.restore(
		path,
		commit,
		existing ? { kind: "match", etag: existing.etag } : { kind: "absent" },
	);
}
