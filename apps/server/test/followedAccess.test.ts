import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	ACCESS_MOVED_HEADER,
	type AccessRole,
	type EntriesResponse,
	type ListResponse,
	type SearchResponse,
	type VaultResponse,
} from "../../../packages/protocol/src/index.ts";
import { TOKEN } from "./accessHelpers.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

// TOL-658: a share names a note by where it was in one commit. Whatever the note is called by
// now, the people it is shared with find it, and nobody finds another note in its old place.

const NOTE = "plans/trip.md";
const MOVED = "travel/norway.md";
const OTHER = "private/salaries.md";
const COMMIT = /^[0-9a-f]{40}$/u;

let served: ServedVault;

beforeEach(async () => {
	served = await ServedVault.start();
	await served.write({ path: NOTE, content: TRIP });
	await served.write({ path: OTHER, content: SALARIES });
});

afterEach(() => served.stop());

/** A ticket for the note at a path as the vault is now. */
async function guest(
	role: AccessRole = "viewer",
	path = NOTE,
): Promise<string> {
	return datedTicket({
		grants: [{ scope: path, role }],
		at: await served.head(),
	});
}

const statusOf = async (credential: string, path: string): Promise<number> =>
	(await served.read({ credential, path })).status;

async function grantsOf(
	credential: string,
): Promise<NonNullable<VaultResponse["access"]>["grants"]> {
	const { access } = await served.json<VaultResponse>({
		path: "/v1/vault",
		credential,
	});
	return access?.grants ?? [];
}

describe("a note that is renamed after it was shared", () => {
	it("opens under its new name, and under the old one no more", async () => {
		const credential = await guest();

		await served.rename(NOTE, MOVED);

		expect(await served.read({ credential, path: MOVED })).toEqual({
			status: 200,
			text: TRIP,
		});
		expect(await statusOf(credential, NOTE)).toBe(404);
	});

	it("opens when its folder was moved, twice", async () => {
		const credential = await guest();

		for (const [from, to] of [
			["plans", "2026/plans"],
			["2026", "archive"],
		])
			await served.post({ path: "/v1/folders/rename", body: { from, to } });

		expect(await statusOf(credential, "archive/plans/trip.md")).toBe(200);
		expect(await statusOf(credential, NOTE)).toBe(404);
	});

	it("opens when only git knows that it was renamed", async () => {
		const credential = await guest();

		await served.commitWithGit({ [NOTE]: null, [MOVED]: TRIP });

		expect(await statusOf(credential, MOVED)).toBe(200);
	});

	it("is the only note the guest sees, wherever notes are listed", async () => {
		const credential = await guest();
		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: SALARIES });

		const { files } = await served.json<ListResponse>({
			path: "/v1/files",
			credential,
		});
		const { entries } = await served.json<EntriesResponse>({
			path: "/v1/entries",
			credential,
		});
		const { results } = await served.json<SearchResponse>({
			path: "/v1/search?q=the",
			credential,
		});

		for (const found of [files, entries, results])
			expect(found.map(({ path }) => path)).toEqual([MOVED]);
	});

	it("is described with its new path, the one in the ticket and the id of its grant", async () => {
		const credential = datedTicket({
			grants: [{ scope: NOTE, role: "editor", id: "5f0c1d2e" }],
			at: await served.head(),
		});
		const shared = { role: "editor", id: "5f0c1d2e" };
		expect(await grantsOf(credential)).toEqual([{ ...shared, scope: NOTE }]);

		await served.rename(NOTE, MOVED);

		expect(await grantsOf(credential)).toEqual([
			{ ...shared, scope: MOVED, was: NOTE },
		]);
	});

	it("tells whoever minted the ticket that the note has moved, also on a refusal", async () => {
		const credential = await guest();
		const movedAt = async (path: string): Promise<string | null> =>
			(await served.call({ path, credential })).headers.get(
				ACCESS_MOVED_HEADER,
			);
		expect(await movedAt("/v1/vault")).toBeNull();

		await served.rename(NOTE, MOVED);

		expect(await movedAt("/v1/vault")).toBe("1");
		expect(await movedAt(`/v1/files/${NOTE}`)).toBe("1");
	});
});

describe("another note in the old place", () => {
	it("is closed to the guest, whoever made it", async () => {
		const credential = await guest("editor");
		await served.rename(NOTE, MOVED);

		await served.write({ path: NOTE, content: SALARIES });

		expect(await statusOf(credential, NOTE)).toBe(404);
		expect(
			await served.write({ credential, path: NOTE, content: "# Mine\n" }),
		).toBe(404);
		expect((await served.read({ path: NOTE })).text).toBe(SALARIES);
	});

	it("is closed to the guest when git replaced the one with the other", async () => {
		const credential = await guest();

		await served.commitWithGit({ [NOTE]: SALARIES });

		expect(await statusOf(credential, NOTE)).toBe(404);
		expect(await grantsOf(credential)).toEqual([]);
	});

	it("stays with its own guest when two notes swap their names", async () => {
		const trip = await guest();
		const salaries = datedTicket({
			subject: "guest-2",
			grants: [{ scope: OTHER, role: "viewer", at: await served.head() }],
		});

		await served.commitWithGit({ [NOTE]: SALARIES, [OTHER]: TRIP });

		expect(await served.read({ credential: trip, path: OTHER })).toEqual({
			status: 200,
			text: TRIP,
		});
		expect(await served.read({ credential: salaries, path: NOTE })).toEqual({
			status: 200,
			text: SALARIES,
		});
		expect(await statusOf(trip, NOTE)).toBe(404);
		expect(await statusOf(salaries, OTHER)).toBe(404);
	});

	it("is not written by a guest whose edit crosses the change that put it there", async () => {
		const credential = await guest("editor");

		// The vault only hears of it when it stores the guest's edit.
		await served.commitElsewhere({ [NOTE]: SALARIES, [MOVED]: TRIP });

		expect(
			await served.write({ credential, path: NOTE, content: "# Mine\n" }),
		).toBe(404);
		expect((await served.read({ path: NOTE })).text).toBe(SALARIES);
	});
});

describe("a shared note that is deleted", () => {
	it("is gone for the guest, and back when it is restored", async () => {
		const credential = await guest("editor");

		const { checkpoint } = await served.remove(NOTE);

		expect(checkpoint).toMatch(COMMIT);
		expect(await statusOf(credential, NOTE)).toBe(404);
		expect(await grantsOf(credential)).toEqual([]);

		await served.post({ path: "/v1/restore", body: { path: NOTE, checkpoint } });

		expect(await served.read({ credential, path: NOTE })).toEqual({
			status: 200,
			text: TRIP,
		});
	});

	it("does not open a new note of the same name", async () => {
		const credential = await guest();
		await served.remove(NOTE);

		await served.write({ path: NOTE, content: "# Trip\n\nWithout guests.\n" });

		expect(await statusOf(credential, NOTE)).toBe(404);
	});
});

describe("what a guest may do with a renamed note", () => {
	it("writes to it under its new name", async () => {
		const credential = await guest("editor");
		await served.rename(NOTE, MOVED);

		const content = `${TRIP}\nPaul also brings the oars.\n`;

		expect(await served.write({ credential, path: MOVED, content })).toBe(200);
		expect((await served.read({ path: MOVED })).text).toBe(content);
	});

	it("keeps a viewer from writing to it", async () => {
		const credential = await guest("viewer");
		await served.rename(NOTE, MOVED);

		expect(
			await served.write({ credential, path: MOVED, content: "# Mine\n" }),
		).toBe(403);
	});

	it("follows the one note a member may edit, next to a vault they may only read", async () => {
		const credential = datedTicket({
			grants: [
				{ scope: "*", role: "viewer" },
				{ scope: NOTE, role: "editor" },
			],
			at: await served.head(),
		});
		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: SALARIES });

		const written = (path: string): Promise<number> =>
			served.write({ credential, path, content: `${TRIP}\nMore.\n` });

		expect(await written(MOVED)).toBe(200);
		expect(await written(NOTE)).toBe(403);
		expect(await statusOf(credential, NOTE)).toBe(200);
	});
});

describe("tickets that say in which commit a note was shared", () => {
	it("may say it per note, for shares made at different times", async () => {
		const first = await served.head();
		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: "# Second\n\nA new plan.\n" });
		const second = await served.head();
		const credential = datedTicket({
			at: second,
			grants: [
				{ scope: NOTE, role: "viewer", at: first },
				{ scope: OTHER, role: "viewer" },
			],
		});

		expect(await statusOf(credential, MOVED)).toBe(200);
		expect(await statusOf(credential, OTHER)).toBe(200);
		expect(await statusOf(credential, NOTE)).toBe(404);
	});

	it("open nothing when the vault does not know the commit, or not the note in it", async () => {
		const unknown = datedTicket({
			grants: [{ scope: NOTE, role: "viewer" }],
			at: "0123456789012345678901234567890123456789",
		});
		const missing = await guest("viewer", "never/there.md");

		for (const credential of [unknown, missing]) {
			expect(await statusOf(credential, NOTE)).toBe(404);
			expect(await grantsOf(credential)).toEqual([]);
		}
	});

	it("still open the path when they do not say it, as front ends before did", async () => {
		const credential = datedTicket({
			grants: [{ scope: NOTE, role: "viewer" }],
		});
		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: SALARIES });

		expect(await statusOf(credential, NOTE)).toBe(200);
		expect(await statusOf(credential, MOVED)).toBe(404);
	});

	it.each([
		["no commit", { at: "HEAD" }],
		["not even text", { at: 7 as unknown as string }],
		["an option", { at: "--all" }],
		[
			"an id of two words",
			{ grants: [{ scope: NOTE, role: "viewer" as const, id: "two words" }] },
		],
		[
			"an endless id",
			{ grants: [{ scope: NOTE, role: "viewer" as const, id: "a".repeat(65) }] },
		],
		[
			"no commit for one note",
			{ grants: [{ scope: NOTE, role: "viewer" as const, at: "main" }] },
		],
		[
			"a commit for the whole vault",
			{
				grants: [
					{ scope: "*", role: "viewer" as const, at: "a".repeat(40) },
				],
			},
		],
		[
			"a commit for a file that is no note",
			{
				at: "a".repeat(40),
				grants: [{ scope: "attachments/pixel.bin", role: "viewer" as const }],
			},
		],
	])("are refused when they name %s", async (_what, parts) => {
		const credential = datedTicket({
			grants: [{ scope: NOTE, role: "viewer" }],
			...parts,
		});

		expect(await statusOf(credential, NOTE)).toBe(401);
	});

	it("leave the owner alone", async () => {
		await served.rename(NOTE, MOVED);

		expect(await statusOf(TOKEN, MOVED)).toBe(200);
	});
});
