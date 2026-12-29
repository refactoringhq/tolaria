import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vaultPath } from "../src/paths.ts";
import type { NoteMark } from "../src/trail/noteTrail.ts";
import { GitVault } from "./gitVault.ts";

// TOL-658: a share names a note by where it was in one commit. These tests show that the note
// is found again after every kind of rename, and that no other note is ever taken for it.

const TRIP = `# Trip to Norway

We take the night train from Oslo to Bergen on the fourth of June.
Anna books the cabin by the fjord, and Paul brings the boat.
On the last evening everybody cooks one dish from home.
The way back goes over the mountains, with a stop at the glacier.
`;
const SALARIES = `# Salaries

Everything in this table is confidential and stays with the two founders.
Maria moves to the senior level in March, with a raise of eight percent.
Two open positions wait for the budget of the second quarter.
`;
const meeting = ({ name, own = "" }: { name: string; own?: string }): string =>
	`---\ntype: Meeting\n---\n# ${name}\n\n## Who is there and who is missing today\n\n## What we decided and what comes next\n\n## Open questions for the next meeting\n${own}`;

let there: GitVault;

beforeEach(async () => {
	there = await GitVault.open();
});

afterEach(() => there.close());

/** The note at `path` as a share names it: by the vault's current commit. */
async function mark(path: string): Promise<NoteMark> {
	return { path: vaultPath(path), commit: await there.head() };
}

/** Where a note is now, for reading: its path, or that it is gone and where it last was. */
async function whereIs(note: NoteMark): Promise<string> {
	const place = await there.vault.trail.place(note);
	if (!place) return "unknown";
	return place.gone ? `gone from ${place.path}` : place.path;
}

/** The same question asked by a server that starts anew and has to look at all commits. */
async function whereIsAfterRestart(note: NoteMark): Promise<string> {
	await there.restart();
	return whereIs(note);
}

describe("a note renamed through this server", () => {
	it("is found under its new name, over several renames and a restart", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.rename({ "trip.md": "norway.md" });
		expect(await whereIs(trip)).toBe("norway.md");
		await there.rename({ "norway.md": "travel/norway-2027.md" });
		await there.rename({ "travel/norway-2027.md": "travel/north.md" });
		expect(await whereIs(trip)).toBe("travel/north.md");
		expect(await whereIsAfterRestart(trip)).toBe("travel/north.md");
	});

	it("is found after a rename that changes its title, and when all of its text is replaced", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.vault.rename(vaultPath("trip.md"), vaultPath("norway.md"), {
			title: "Norway",
		});
		await there.save({ "norway.md": "Nothing of the old text is left.\n" });
		expect(await whereIs(trip)).toBe("norway.md");
	});

	it("is found after its folder was renamed", async () => {
		await there.save({
			"travel/plans/trip.md": TRIP,
			"travel/plans/other.md": SALARIES,
		});
		const trip = await mark("travel/plans/trip.md");
		await there.vault.renameFolder(vaultPath("travel"), vaultPath("journeys"));
		expect(await whereIs(trip)).toBe("journeys/plans/trip.md");
		await there.vault.renameFolder(
			vaultPath("journeys/plans"),
			vaultPath("journeys/ideas"),
		);
		expect(await whereIs(trip)).toBe("journeys/ideas/trip.md");
	});

	it("is found when the names themselves contain the word that joins them", async () => {
		await there.save({
			"from here to there.md": TRIP,
			"a to b/c.md": SALARIES,
		});
		const trip = await mark("from here to there.md");
		const inFolder = await mark("a to b/c.md");
		await there.rename({
			"from here to there.md": "there to here to there.md",
		});
		await there.vault.renameFolder(
			vaultPath("a to b"),
			vaultPath("b to a to b"),
		);
		expect(await whereIs(trip)).toBe("there to here to there.md");
		expect(await whereIs(inFolder)).toBe("b to a to b/c.md");
	});

	it("is not a new note under its old name", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.rename({ "trip.md": "norway.md" });
		await there.save({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("norway.md");
		await there.remove("norway.md");
		expect(await whereIs(trip)).toBe("gone from norway.md");
	});

	it("is still the same one after two notes swapped their names", async () => {
		await there.save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await there.rename({ "a.md": "c.md" });
		await there.rename({ "b.md": "a.md" });
		await there.rename({ "c.md": "b.md" });
		expect([await whereIs(a), await whereIs(b)]).toEqual(["b.md", "a.md"]);
		expect(await whereIsAfterRestart(a)).toBe("b.md");
	});
});

describe("a note deleted through this server", () => {
	it("is gone, with the commit that still had it, and a new note of its name is not it", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		const checkpoint = await there.remove("trip.md");
		expect(await there.vault.trail.place(trip)).toMatchObject({
			path: "trip.md",
			gone: { commit: checkpoint },
		});
		await there.save({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("is back once it is restored, also for a server that only knows it as gone", async () => {
		await there.save({ "trip.md": "" });
		const trip = await mark("trip.md");
		await there.rename({ "trip.md": "norway.md" });
		const checkpoint = await there.remove("norway.md");
		expect(await whereIs(trip)).toBe("gone from norway.md");
		const gone: NoteMark = {
			path: vaultPath("norway.md"),
			commit: checkpoint,
			goneBy: (await there.vault.info()).head,
		};
		await there.vault.restore(vaultPath("norway.md"), checkpoint, {
			kind: "absent",
		});
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIs(gone)).toBe("norway.md");
		expect(await whereIsAfterRestart(gone)).toBe("norway.md");
	});

	it("is not back when another note of its name is restored", async () => {
		await there.save({ "trip.md": "" });
		const first = await mark("trip.md");
		await there.remove("trip.md");
		await there.save({ "trip.md": "" });
		const second = await mark("trip.md");
		const checkpoint = await there.remove("trip.md");
		await there.vault.restore(vaultPath("trip.md"), checkpoint, {
			kind: "absent",
		});
		expect(await whereIs(first)).toBe("gone from trip.md");
		expect(await whereIs(second)).toBe("trip.md");
	});

	it("is back when its text is written again as it was, unless there was none to know it by", async () => {
		await there.save({ "trip.md": TRIP, "empty.md": "# Empty\n" });
		const [trip, empty] = [await mark("trip.md"), await mark("empty.md")];
		await there.remove("trip.md");
		await there.remove("empty.md");
		await there.save({ "trip.md": TRIP, "empty.md": "# Empty\n" });
		expect(await whereIs(trip)).toBe("trip.md");
		expect(await whereIs(empty)).toBe("gone from empty.md");
	});
});

describe("a note renamed with git", () => {
	it("is found by its text, also with a new title and a small edit", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.withGit({ "trip.md": null, "travel/trip.md": TRIP });
		expect(await whereIs(trip)).toBe("travel/trip.md");
		const edited = TRIP.replace("Trip to Norway", "Norway").replace(
			"fourth",
			"fifth",
		);
		await there.withGit({ "travel/trip.md": null, "norway.md": edited });
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIsAfterRestart(trip)).toBe("norway.md");
	});

	it("is found when it is short", async () => {
		await there.save({ "list.md": "# List\n\n- milk\n- eggs\n- bread\n" });
		const list = await mark("list.md");
		await there.withGit({
			"list.md": null,
			"home/list.md": "# List\n\n- milk\n- eggs\n- bread\n",
		});
		expect(await whereIs(list)).toBe("home/list.md");
	});

	it("is found with its folder, and in a chain of names within one commit", async () => {
		await there.save({ "travel/a.md": TRIP, "travel/b.md": SALARIES });
		const [a, b] = [await mark("travel/a.md"), await mark("travel/b.md")];
		await there.withGit({
			"travel/a.md": null,
			"travel/b.md": null,
			"trips/a.md": TRIP,
			"trips/b.md": SALARIES,
		});
		expect([await whereIs(a), await whereIs(b)]).toEqual([
			"trips/a.md",
			"trips/b.md",
		]);
		await there.withGit({
			"trips/a.md": null,
			"trips/b.md": TRIP,
			"trips/c.md": SALARIES,
		});
		expect([await whereIs(a), await whereIs(b)]).toEqual([
			"trips/b.md",
			"trips/c.md",
		]);
	});

	it("is still the same one after two notes swapped their names in one commit", async () => {
		await there.save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await there.withGit({ "a.md": SALARIES, "b.md": TRIP });
		expect([await whereIs(a), await whereIs(b)]).toEqual(["b.md", "a.md"]);
	});

	it("is found when a new note takes its old name in the same commit", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.withGit({ "trip.md": SALARIES, "norway.md": TRIP });
		expect(await whereIs(trip)).toBe("norway.md");
	});

	it("is told apart from the other notes of its template by its own text", async () => {
		await there.save({
			"monday.md": meeting({
				name: "Monday",
				own: "Anna asks for the new office keys.\n",
			}),
		});
		await there.save({
			"tuesday.md": meeting({
				name: "Tuesday",
				own: "The printer has to be replaced soon.\n",
			}),
		});
		const monday = await mark("monday.md");
		await there.withGit({
			"monday.md": null,
			"tuesday.md": null,
			"m1.md": meeting({
				name: "Tuesday",
				own: "The printer has to be replaced soon.\n",
			}),
			"m2.md": meeting({
				name: "Monday",
				own: "Anna asks for the new office keys.\n",
			}),
		});
		expect(await whereIs(monday)).toBe("m2.md");
	});
});

describe("a change made with git that leaves the note in doubt", () => {
	it("closes a note that was deleted, and replaced by a new one of its name", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.withGit({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("closes a note replaced by a new one from the same template", async () => {
		await there.save({
			"monday.md": meeting({
				name: "Monday",
				own: "Anna asks for the new office keys.\n",
			}),
		});
		await there.save({
			"tuesday.md": meeting({ name: "Tuesday" }),
			"weekly.md": meeting({ name: "Weekly" }),
		});
		const [monday, weekly] = [await mark("monday.md"), await mark("weekly.md")];
		await there.withGit({
			"monday.md": meeting({
				name: "Monday",
				own: "Nobody may know that we sell the company.\n",
			}),
			"weekly.md": meeting({
				name: "Weekly",
				own: "Nobody may know that we sell the company.\n",
			}),
		});
		expect(await whereIs(monday)).toBe("gone from monday.md");
		expect(await whereIs(weekly)).toBe("gone from weekly.md");
	});

	it("closes a note that has no text of its own when it is moved", async () => {
		await there.save({
			"monday.md": meeting({ name: "Monday" }),
			"tuesday.md": meeting({ name: "Tuesday" }),
		});
		const monday = await mark("monday.md");
		await there.withGit({
			"monday.md": null,
			"wednesday.md": meeting({ name: "Wednesday" }),
		});
		expect(await whereIs(monday)).toBe("gone from monday.md");
	});

	it("closes a note whose text now stands in two others, or within a longer one", async () => {
		await there.save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await there.withGit({
			"a.md": null,
			"copy-1.md": TRIP,
			"copy-2.md": TRIP,
			"b.md": null,
			"journal.md": `# Journal\n\n${SALARIES}\n${"Something private that happened that day, and nobody else knows about it. ".repeat(9)}\n`,
		});
		expect(await whereIs(a)).toBe("gone from a.md");
		expect(await whereIs(b)).toBe("gone from b.md");
	});

	it("closes a note that a new one of its name quotes after it moved away", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.withGit({
			"trip.md": `# Secret\n\nAnna books the cabin by the fjord, and Paul brings the boat.\n${SALARIES}`,
			"norway.md": TRIP,
		});
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("closes a note that was moved to a hidden folder, such as a trash", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.withGit({ "trip.md": null, ".trash/trip.md": TRIP });
		expect(await whereIs(trip)).toBe("gone from trip.md");
		await there.withGit({ "trip.md": TRIP, ".trash/trip.md": null });
		expect(await whereIs(trip)).toBe("trip.md");
	});

	it("does not know a note whose commit this vault never had, or that the commit did not have", async () => {
		const never = {
			path: vaultPath("welcome.md"),
			commit: `${"0".repeat(39)}1`,
		};
		expect(await whereIs(never)).toBe("unknown");
		expect(await whereIs(await mark("missing.md"))).toBe("unknown");
	});
});

describe("a note edited with git", () => {
	it("stays the same one while it keeps some of its own text", async () => {
		await there.save({ "trip.md": TRIP });
		await there.save({
			"list.md": "# List\n\n- [ ] milk\n- [ ] eggs\n- [ ] bread\n",
		});
		const [trip, list] = [await mark("trip.md"), await mark("list.md")];
		await there.withGit({
			"trip.md": `# Norway\n\nAnna books the cabin by the fjord, and Paul brings the boat.\n${"A new paragraph about the ferry and the tickets. ".repeat(20)}\n`,
			"list.md":
				"# List\n\n- [x] milk\n- [x] eggs\n- [ ] butter\n- [ ] coffee\n",
		});
		expect([await whereIs(trip), await whereIs(list)]).toEqual([
			"trip.md",
			"list.md",
		]);
	});

	it("stays the same one when only its properties change", async () => {
		await there.save({
			"monday.md": meeting({ name: "Monday" }),
			"tuesday.md": meeting({ name: "Tuesday" }),
		});
		const monday = await mark("monday.md");
		await there.withGit({
			"monday.md": meeting({ name: "Monday" }).replace(
				"type: Meeting",
				"type: Meeting\nstatus: done",
			),
		});
		expect(await whereIs(monday)).toBe("monday.md");
	});
});

describe("changes that cross each other", () => {
	it("follows a rename on one side and an edit on the other through git's merge", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.pullThere();
		await there.commitThere({ "trip.md": TRIP.replace("fourth", "fifth") });
		await there.rename({ "trip.md": "norway.md" });
		await there.pullThere();
		await there.pushThere();
		await there.vault.syncNow();
		expect(
			(await there.vault.read(vaultPath("norway.md"))).bytes.toString(),
		).toContain("fifth");
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIsAfterRestart(trip)).toBe("norway.md");
	});

	it("closes a note that was deleted here and is only kept in part by a merge", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.pullThere();
		await there.commitThere({ "other.md": SALARIES });
		await there.remove("trip.md");
		await there.pullThere();
		await there.pushThere();
		await there.vault.syncNow();
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("finds a note by its text after the remote's history was rewritten, and leaves it rewritten", async () => {
		await there.save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await there.save({ "secret.md": SALARIES });
		await there.rename({ "trip.md": "norway.md" });
		await there.pullThere();
		await there.fixture.desktop.run(["reset", "-q", "--soft", "HEAD~3"]);
		await there.fixture.desktop.run([
			"commit",
			"-q",
			"-m",
			"One commit for all",
		]);
		await there.fixture.desktop.run([
			"push",
			"-q",
			"-f",
			"hub",
			"HEAD:refs/heads/main",
		]);
		await there.vault.syncNow();
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await there.fixture.desktop.log()).toEqual([
			"One commit for all",
			"Seed vault",
		]);
	});

	it("follows what was renamed and deleted here while the remote moved on", async () => {
		await there.save({ "a.md": TRIP, "b.md": SALARIES, "empty.md": "" });
		await there.restart({ pushDebounceMs: 60_000 });
		const marks = [
			await mark("a.md"),
			await mark("b.md"),
			await mark("empty.md"),
		];
		await there.rename({ "a.md": "c.md" });
		await there.rename({ "b.md": "a.md" });
		await there.rename({ "empty.md": "blank.md" });
		await there.rename({ "c.md": "b.md" });
		await there.pullThere();
		await there.commitThere({
			"a.md": `${TRIP}One more line from the other side.\n`,
			"new.md": "New\n",
		});
		await there.pushThere();
		await there.vault.syncNow();
		const places = [];
		for (const each of marks) places.push(await whereIs(each));
		expect(places).toEqual(["b.md", "a.md", "blank.md"]);
		expect(await whereIsAfterRestart(marks[2])).toBe("blank.md");
		expect(await there.fixture.desktop.log()).toContain(
			"Rename empty.md to blank.md",
		);
	});
});
