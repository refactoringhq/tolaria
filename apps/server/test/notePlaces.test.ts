import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
	NotePlaceAnswer,
	NotePlaceQuery,
	NotePlacesResponse,
} from "../../../packages/protocol/src/index.ts";
import { git } from "../src/git.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

// TOL-658: the front end keeps its shares by asking where their notes are now. What it keeps is
// a path and the commit in which the note was there, so an answer that comes late, twice or
// not at all never makes a share mean another note.

const NOTE = "plans/trip.md";
const MOVED = "travel/norway.md";
const OTHER = "private/salaries.md";

let served: ServedVault;

beforeEach(async () => {
	served = await ServedVault.start();
	await served.write({ path: NOTE, content: TRIP });
	await served.write({ path: OTHER, content: SALARIES });
});

afterEach(() => served.stop());

async function places(...notes: NotePlaceQuery[]): Promise<NotePlaceAnswer[]> {
	const answered = await served.post<NotePlacesResponse>({
		path: "/v1/access/places",
		body: { notes },
	});
	return answered.notes;
}

async function refusal(body: unknown, credential?: string): Promise<number> {
	const response = await served.call({
		path: "/v1/access/places",
		method: "POST",
		body: JSON.stringify(body),
		credential,
	});
	await response.arrayBuffer();
	return response.status;
}

/** The question an answer is kept for: what a share says from then on. */
const kept = ({ path, at, goneBy }: NotePlaceAnswer): NotePlaceQuery => ({
	path,
	...(at && { at }),
	...(goneBy && { goneBy }),
});

const DAY_MS = 24 * 60 * 60 * 1000;
const inTheFuture = (): number => Date.now() + 60_000;

describe("a note that is where its share says", () => {
	it("is answered with the question and its title, although the vault changed since", async () => {
		const at = await served.head();
		await served.write({ path: "today.md", content: "# Today\n" });

		expect(await places({ path: NOTE, at })).toEqual([
			{ path: NOTE, at, title: "Trip to Norway" },
		]);
	});

	it("gets a newer commit when the kept one is far behind, and stays the same note", async () => {
		const at = await served.head();
		const { desktop } = served.fixture;
		await desktop.run(["pull", "-q", "--ff-only"]);
		for (let count = 0; count < 201; count++)
			await desktop.run(["commit", "-q", "--allow-empty", "-m", "nothing"]);
		await desktop.run(["push", "-q", "hub", "HEAD:refs/heads/main"]);
		await served.vault.syncNow();

		expect(await places({ path: NOTE, at })).toEqual([
			{ path: NOTE, at: await served.head(), title: "Trip to Norway" },
		]);
	}, 30_000);

	it("gets a new commit when the remote's history was rewritten", async () => {
		const at = await served.head();
		const { desktop } = served.fixture;
		await desktop.run(["pull", "-q", "--ff-only"]);
		await desktop.run(["commit", "-q", "--amend", "-m", "Written again"]);
		await desktop.run(["push", "-q", "--force", "hub", "HEAD:refs/heads/main"]);
		await served.vault.syncNow();

		const head = await served.head();

		expect(head).not.toBe(at);
		expect(await places({ path: NOTE, at })).toEqual([
			{ path: NOTE, at: head, title: "Trip to Norway" },
		]);
	});
});

describe("a note that was renamed", () => {
	it("is answered with its new path and title, and the commit that has it there", async () => {
		const at = await served.head();
		const content = TRIP.replace("# Trip to Norway", "# Norway");
		await served.write({ path: NOTE, content });
		await served.rename(NOTE, MOVED);

		expect(await places({ path: NOTE, at })).toEqual([
			{ path: MOVED, at: await served.head(), title: "Norway" },
		]);
	});

	it("is found from any commit its share ever kept", async () => {
		const first = await served.head();
		await served.rename(NOTE, "plans/norway.md");
		const second = await served.head();
		await served.post({
			path: "/v1/folders/rename",
			body: { from: "plans", to: "archive" },
		});
		const now = { path: "archive/norway.md", at: await served.head() };

		const found = await places(
			{ path: NOTE, at: first },
			{ path: "plans/norway.md", at: second },
			now,
		);

		expect(found.map(kept)).toEqual([now, now, now]);
	});

	it("keeps its own share when two notes swap their names", async () => {
		const at = await served.head();
		await served.commitWithGit({ [NOTE]: SALARIES, [OTHER]: TRIP });
		const head = await served.head();

		expect(await places({ path: NOTE, at }, { path: OTHER, at })).toEqual([
			{ path: OTHER, at: head, title: "Trip to Norway" },
			{ path: NOTE, at: head, title: "Salaries" },
		]);
	});

	it("brings all the shares it is asked about to the same commit", async () => {
		const first = await served.head();
		await served.write({ path: "today.md", content: "# Today\n" });
		const second = await served.head();

		const found = await places(
			{ path: NOTE, at: first },
			{ path: OTHER, at: second },
		);

		expect(new Set(found.map(({ at }) => at))).toEqual(
			new Set([await served.head()]),
		);
	});
});

describe("a note that was deleted", () => {
	it("is gone, whatever has its name now, until it is restored", async () => {
		const at = await served.head();
		const { checkpoint } = await served.remove(NOTE);
		const goneBy = await served.head();

		const [gone] = await places({ path: NOTE, at });

		expect(gone).toEqual({ path: NOTE, at: checkpoint, goneBy });
		await served.write({ path: NOTE, content: SALARIES });
		expect(await places(kept(gone))).toEqual([gone]);
		await served.remove(NOTE);
		await served.post({
			path: "/v1/restore",
			body: { path: NOTE, checkpoint },
		});
		expect(await places(kept(gone))).toEqual([
			{ path: NOTE, at: await served.head(), title: "Trip to Norway" },
		]);
	});

	it("is remembered by its last path", async () => {
		const at = await served.head();
		await served.rename(NOTE, MOVED);
		const { checkpoint } = await served.remove(MOVED);

		expect(await places({ path: NOTE, at })).toEqual([
			{ path: MOVED, at: checkpoint, goneBy: await served.head() },
		]);
	});
});

describe("a new share", () => {
	it("means the note that is there now", async () => {
		await served.rename(NOTE, MOVED);
		await served.write({ path: NOTE, content: SALARIES });

		expect(await places({ path: NOTE })).toEqual([
			{ path: NOTE, at: await served.head(), title: "Salaries" },
		]);
	});

	it("means nothing when there is no such note", async () => {
		expect(await places({ path: "nothing.md" })).toEqual([
			{ path: "nothing.md" },
		]);
	});
});

describe("a share from before shares kept a commit", () => {
	it("gets one while its note is still there", async () => {
		const since = inTheFuture();

		expect(await places({ path: NOTE, since })).toEqual([
			{ path: NOTE, at: await served.head(), title: "Trip to Norway" },
		]);
	});

	it("never comes to mean a note that is somewhere else, or was not there then", async () => {
		const before = Date.now() - 60_000;
		const since = inTheFuture();
		await served.rename(NOTE, MOVED);

		expect(
			await places({ path: NOTE, since }, { path: OTHER, since: before }),
		).toEqual([{ path: NOTE }, { path: OTHER }]);
	});

	it("does not come to mean the note that took the place", async () => {
		const { desktop } = served.fixture;
		await desktop.run(["pull", "-q", "--ff-only"]);
		const { stdout } = await desktop.run(["log", "-1", "--format=%ct", NOTE]);
		const since = Number(stdout) * 1000;
		await new Promise((resolve) => setTimeout(resolve, 1100));
		await served.remove(NOTE);
		await served.write({ path: NOTE, content: SALARIES });

		expect(await places({ path: NOTE, since })).toEqual([{ path: NOTE }]);
	});

	it("does not come to mean a note that took the place around the time it was shared", async () => {
		await served.remove(NOTE);
		await served.write({ path: NOTE, content: SALARIES });

		expect(await places({ path: NOTE, since: inTheFuture() })).toEqual([
			{ path: NOTE },
		]);
	});

	it("does not come to mean a note that was moved there around that time", async () => {
		await served.write({ path: OTHER, content: SALARIES });
		await served.remove(NOTE);
		await served.rename(OTHER, NOTE);

		expect(await places({ path: NOTE, since: inTheFuture() })).toEqual([
			{ path: NOTE },
		]);
	});

	it("means the only note that was there since the one before had been gone for a day", async () => {
		await served.remove(NOTE);
		const gone = Date.now();
		await new Promise((resolve) => setTimeout(resolve, 1100));
		await served.write({ path: NOTE, content: SALARIES });

		expect(await places({ path: NOTE, since: gone + DAY_MS })).toEqual([
			{ path: NOTE, at: await served.head(), title: "Salaries" },
		]);
	});

	it("means the note that had been there for more than a day when it was shared", async () => {
		await served.remove(NOTE);
		await served.write({ path: NOTE, content: SALARIES });
		const at = await served.head();
		const since = Date.now() + 2 * DAY_MS;

		expect(await places({ path: NOTE, since })).toEqual([
			{ path: NOTE, at, title: "Salaries" },
		]);
	});
});

describe("what the vault does not know", () => {
	it("is answered with the path alone", async () => {
		const at = await served.head();
		const unknown = "0".repeat(40);

		expect(
			await places(
				{ path: NOTE, at: unknown },
				{ path: "nothing.md", at },
				{ path: ".hidden/plans.md", at },
				{ path: "../outside.md", at },
				{ path: "attachments/pixel.bin", at },
				{ path: NOTE, at },
			),
		).toEqual([
			{ path: NOTE },
			{ path: "nothing.md" },
			{ path: ".hidden/plans.md" },
			{ path: "../outside.md" },
			{ path: "attachments/pixel.bin" },
			{ path: NOTE, at, title: "Trip to Norway" },
		]);
	});

	it("is a question it refuses when it cannot be read", async () => {
		for (const notes of [
			undefined,
			"plans/trip.md",
			[NOTE],
			[{ at: "main", path: NOTE }],
			[{ path: 7 }],
			[{ path: NOTE, since: "yesterday" }],
			[{ path: NOTE, goneBy: "HEAD" }],
			Array.from({ length: 1001 }, () => ({ path: NOTE })),
		])
			expect(await refusal({ notes })).toBe(400);
	});
});

it("only the bearer token asks", async () => {
	const at = await served.head();
	const grants = [{ scope: "*", role: "editor" as const }];

	expect(await refusal({ notes: [] }, datedTicket({ grants }))).toBe(403);
	expect(
		await refusal(
			{ notes: [] },
			datedTicket({ grants: [{ scope: NOTE, role: "viewer" }], at }),
		),
	).toBe(403);
});

describe("while commits wait for their push", () => {
	let waiting: ServedVault;

	beforeEach(async () => {
		waiting = await ServedVault.start(false, {
			pushDebounceMs: 60_000,
			maxPushDelayMs: 60_000,
		});
	});

	afterEach(() => waiting.stop());

	const ask = (note: NotePlaceQuery): Promise<Response> =>
		waiting.call({
			path: "/v1/access/places",
			method: "POST",
			body: JSON.stringify({ notes: [note] }),
		});

	it("answers with a commit that the remote has", async () => {
		await waiting.write({ path: NOTE, content: TRIP });

		const response = await ask({ path: NOTE });

		const { notes } = (await response.json()) as NotePlacesResponse;
		const { stdout } = await git(waiting.fixture.remote, ["rev-parse", "main"]);
		expect(notes).toEqual([
			{ path: NOTE, at: stdout.trim(), title: "Trip to Norway" },
		]);
	});

	it("gives no new commit away while the remote cannot be reached, and still knows the old one", async () => {
		const at = await waiting.head();
		await git(waiting.fixture.vaultDir, [
			"remote",
			"set-url",
			"upstream",
			"/nowhere",
		]);
		await waiting.write({ path: NOTE, content: TRIP });

		expect((await ask({ path: NOTE })).status).toBe(503);
		const known = await ask({ path: "welcome.md", at });
		expect(await known.json()).toEqual({
			notes: [{ path: "welcome.md", at, title: "Welcome" }],
		});
	});
});
