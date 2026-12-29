import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
	NotePlaceQuery,
	NotePlacesResponse,
} from "../../../packages/protocol/src/index.ts";
import { datedTicket, SALARIES, ServedVault, TRIP } from "./servedVault.ts";

// TOL-658: people also write with git, on the desktop or at GitHub, and there nothing says which
// note is which. Whoever was given a note keeps it through its edits, and never gets the new one
// that took its name.

let served: ServedVault;

beforeEach(async () => {
	served = await ServedVault.start();
});

afterEach(() => served.stop());

const guestOf = async (path: string): Promise<string> =>
	datedTicket({
		grants: [{ scope: path, role: "viewer" }],
		at: await served.head(),
	});

async function placesOf(...notes: NotePlaceQuery[]) {
	const path = "/v1/access/places";
	return (await served.post<NotePlacesResponse>({ path, body: { notes } }))
		.notes;
}

const GONE = { status: 404, text: "" };

describe("a new note that git gave the name of a shared one", () => {
	const SHORT = "# Note\n\nToday\n";
	const ANOTHER =
		"# Secret\n\nToday we decided to sell the company to Acme for two millions.\n";

	it("opens for nobody the old note was shared with", async () => {
		await served.write({ path: "note.md", content: SHORT });
		const at = await served.head();
		const credential = await guestOf("note.md");

		await served.commitWithGit({ "note.md": ANOTHER, "moved.md": SHORT });

		expect(await served.read({ path: "note.md", credential })).toEqual(GONE);
		const [place] = await placesOf({ path: "note.md", at });
		expect(place).toMatchObject({ at, goneBy: await served.head() });
	});

	it("opens for nobody when the old one left in a commit before it", async () => {
		await served.write({ path: "note.md", content: SHORT });
		const credential = await guestOf("note.md");

		await served.commitElsewhere({ "note.md": null, "moved.md": SHORT });
		await served.commitWithGit({ "note.md": ANOTHER });

		expect(await served.read({ path: "note.md", credential })).toEqual(GONE);
	});
});

describe("a list that starts anew every week under the same name", () => {
	const OPEN = `- [ ] Call the bakery about the order for the summer party
- [ ] Send Maria the list of the rooms in the second building
`;
	const WEEK = `# Week 51\n\n${OPEN}- [ ] Write the invitation\n`;
	const DONE = `# Week 51\n\n${OPEN}- [x] Write the invitation, sent to everybody on Thursday evening\n`;
	const NEXT = `# Week 52\n\n${OPEN}- [ ] Raise for Maria: 90000\n`;

	it.each([
		{ form: "as it was", archived: WEEK },
		{ form: "with its last changes", archived: DONE },
	])(
		"does not show the new week when the old one is archived $form",
		async ({ archived }) => {
			await served.write({ path: "weekly.md", content: WEEK });
			const credential = await guestOf("weekly.md");

			await served.commitWithGit({
				"archive/2026-51.md": archived,
				"weekly.md": NEXT,
			});

			expect(await served.read({ path: "weekly.md", credential })).toEqual(
				GONE,
			);
		},
	);

	it("goes on when only its entries change", async () => {
		await served.write({ path: "weekly.md", content: WEEK });
		const credential = await guestOf("weekly.md");

		await served.commitWithGit({ "weekly.md": DONE });

		expect(await served.read({ path: "weekly.md", credential })).toEqual({
			status: 200,
			text: DONE,
		});
	});
});

describe("notes edited on the desktop", () => {
	const EDITS = [
		{
			path: "kickoff.md",
			was: "# Kickoff with Acme\n",
			now: "# Kickoff with Acme\n\n- Anna shows the plan\n- Paul asks about the budget\n",
		},
		{
			path: "trip.md",
			was: TRIP,
			now: TRIP.replace("fourth", "fifth")
				.replace("Paul", "Peter")
				.replace("one dish", "two dishes")
				.replace("glacier", "lake"),
		},
		{ path: "same.md", was: SALARIES, now: SALARIES },
	];

	async function saveAll(version: "was" | "now"): Promise<void> {
		const files = EDITS.map((edit) => [edit.path, edit[version]]);
		await served.commitWithGit(Object.fromEntries(files));
	}

	it("stay open for the people they are shared with", async () => {
		await saveAll("was");
		const guests = new Map<string, string>();
		for (const { path } of EDITS) guests.set(path, await guestOf(path));

		await saveAll("now");

		for (const { path, now } of EDITS) {
			const credential = guests.get(path);
			expect(await served.read({ path, credential })).toEqual({
				status: 200,
				text: now,
			});
		}
	});

	it("stay shared when the share is from before shares named a commit", async () => {
		await saveAll("was");
		await new Promise((resolve) => setTimeout(resolve, 1100));
		const since = Date.now();
		await new Promise((resolve) => setTimeout(resolve, 1100));
		await saveAll("now");

		const places = await placesOf(
			...EDITS.map(({ path }) => ({ path, since })),
		);

		expect(places.map(({ path, at }) => [path, typeof at])).toEqual(
			EDITS.map(({ path }) => [path, "string"]),
		);
	});
});

describe("a version the owner restores", () => {
	const restore = (checkpoint: string | undefined) =>
		served.post({
			path: "/v1/restore",
			body: { path: "note.md", checkpoint },
		});

	it("is open again when git had emptied the note", async () => {
		await served.write({ path: "note.md", content: TRIP });
		const checkpoint = await served.head();
		const credential = await guestOf("note.md");

		await served.commitWithGit({ "note.md": "" });
		expect(await served.read({ path: "note.md", credential })).toEqual(GONE);
		await restore(checkpoint);

		expect(await served.read({ path: "note.md", credential })).toEqual({
			status: 200,
			text: TRIP,
		});
	});

	it("is open to those who had that note, not to those who had the one it replaces", async () => {
		await served.write({ path: "note.md", content: TRIP });
		const trip = await guestOf("note.md");
		const { checkpoint } = await served.remove("note.md");
		await served.write({ path: "note.md", content: SALARIES });
		const salaries = await guestOf("note.md");
		const later = await served.head();
		const reading = async () => [
			await served.read({ path: "note.md", credential: trip }),
			await served.read({ path: "note.md", credential: salaries }),
		];
		expect(await reading()).toEqual([GONE, { status: 200, text: SALARIES }]);

		await restore(checkpoint);
		expect(await reading()).toEqual([{ status: 200, text: TRIP }, GONE]);

		await restore(later);
		expect(await reading()).toEqual([GONE, { status: 200, text: SALARIES }]);
	});
});
