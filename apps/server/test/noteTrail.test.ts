import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { vaultPath } from "../src/paths.ts";
import type { NoteMark } from "../src/trail/noteTrail.ts";
import type { Vault } from "../src/vault.ts";
import { createFixture, type Fixture, text } from "./helpers.ts";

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

let fixture: Fixture;
let vault: Vault;

beforeEach(async () => {
	fixture = await createFixture();
	vault = await fixture.openVault({ fetchIntervalMs: 0 });
});

afterEach(async () => {
	await vault.idle();
	await fixture.cleanup();
});

type Files = Record<string, string | null>;

/** Files written (or, with null, removed) in the second clone and committed together. */
async function commitThere(files: Files): Promise<void> {
	const { desktop } = fixture;
	for (const [path, content] of Object.entries(files)) {
		const file = join(desktop.dir, path);
		await mkdir(dirname(file), { recursive: true });
		await (content === null ? rm(file) : writeFile(file, content));
	}
	await desktop.run(["add", "-A"]);
	await desktop.run(["commit", "-q", "-m", "desktop: several files"]);
}

const pullThere = (): Promise<unknown> =>
	fixture.desktop.run(["pull", "-q", "--no-rebase", "--no-edit"]);
const pushThere = (): Promise<unknown> =>
	fixture.desktop.run(["push", "-q", "hub", "HEAD:refs/heads/main"]);

/** One commit made with git, as it arrives in the vault. */
async function withGit(files: Files): Promise<void> {
	await pullThere();
	await commitThere(files);
	await pushThere();
	await vault.syncNow();
}

/** Writes files through this server, each in a commit of its own. */
async function save(files: Record<string, string>): Promise<void> {
	for (const [path, content] of Object.entries(files)) {
		const existing = await vault.read(vaultPath(path)).catch(() => null);
		await vault.write(
			vaultPath(path),
			text(content),
			existing ? { kind: "match", etag: existing.etag } : { kind: "absent" },
		);
	}
}

/** Renames notes through this server: the old name before the colon, the new one after it. */
async function rename(names: Record<string, string>): Promise<void> {
	for (const [from, to] of Object.entries(names))
		await vault.rename(vaultPath(from), vaultPath(to));
}

async function remove(path: string): Promise<string> {
	const { head } = await vault.info();
	const { etag } = await vault.read(vaultPath(path));
	await vault.remove(vaultPath(path), etag);
	return head;
}

/** The note at `path` as a share names it: by the vault's current commit. */
async function mark(path: string): Promise<NoteMark> {
	return { path: vaultPath(path), commit: (await vault.info()).head };
}

/** Where a note is now, for reading: its path, or that it is gone and where it last was. */
async function whereIs(note: NoteMark): Promise<string> {
	const place = await vault.trail.place(note);
	if (!place) return "unknown";
	return place.gone ? `gone from ${place.path}` : place.path;
}

/** The same question asked by a server that starts anew and has to look at all commits. */
async function whereIsAfterRestart(note: NoteMark): Promise<string> {
	await vault.idle();
	vault = await fixture.openVault({ fetchIntervalMs: 0 });
	return whereIs(note);
}

describe("a note renamed through this server", () => {
	it("is found under its new name, over several renames and a restart", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await rename({ "trip.md": "norway.md" });
		expect(await whereIs(trip)).toBe("norway.md");
		await rename({ "norway.md": "travel/norway-2027.md" });
		await rename({ "travel/norway-2027.md": "travel/north.md" });
		expect(await whereIs(trip)).toBe("travel/north.md");
		expect(await whereIsAfterRestart(trip)).toBe("travel/north.md");
	});

	it("is found after a rename that changes its title, and when all of its text is replaced", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await vault.rename(vaultPath("trip.md"), vaultPath("norway.md"), {
			title: "Norway",
		});
		await save({ "norway.md": "Nothing of the old text is left.\n" });
		expect(await whereIs(trip)).toBe("norway.md");
	});

	it("is found after its folder was renamed", async () => {
		await save({
			"travel/plans/trip.md": TRIP,
			"travel/plans/other.md": SALARIES,
		});
		const trip = await mark("travel/plans/trip.md");
		await vault.renameFolder(vaultPath("travel"), vaultPath("journeys"));
		expect(await whereIs(trip)).toBe("journeys/plans/trip.md");
		await vault.renameFolder(
			vaultPath("journeys/plans"),
			vaultPath("journeys/ideas"),
		);
		expect(await whereIs(trip)).toBe("journeys/ideas/trip.md");
	});

	it("is found when the names themselves contain the word that joins them", async () => {
		await save({ "from here to there.md": TRIP, "a to b/c.md": SALARIES });
		const trip = await mark("from here to there.md");
		const inFolder = await mark("a to b/c.md");
		await rename({ "from here to there.md": "there to here to there.md" });
		await vault.renameFolder(vaultPath("a to b"), vaultPath("b to a to b"));
		expect(await whereIs(trip)).toBe("there to here to there.md");
		expect(await whereIs(inFolder)).toBe("b to a to b/c.md");
	});

	it("is not a new note under its old name", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await rename({ "trip.md": "norway.md" });
		await save({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("norway.md");
		await remove("norway.md");
		expect(await whereIs(trip)).toBe("gone from norway.md");
	});

	it("is still the same one after two notes swapped their names", async () => {
		await save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await rename({ "a.md": "c.md" });
		await rename({ "b.md": "a.md" });
		await rename({ "c.md": "b.md" });
		expect([await whereIs(a), await whereIs(b)]).toEqual(["b.md", "a.md"]);
		expect(await whereIsAfterRestart(a)).toBe("b.md");
	});
});

describe("a note deleted through this server", () => {
	it("is gone, with the commit that still had it, and a new note of its name is not it", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		const checkpoint = await remove("trip.md");
		expect(await vault.trail.place(trip)).toMatchObject({
			path: "trip.md",
			gone: { commit: checkpoint },
		});
		await save({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("is back once it is restored, also for a server that only knows it as gone", async () => {
		await save({ "trip.md": "" });
		const trip = await mark("trip.md");
		await rename({ "trip.md": "norway.md" });
		const checkpoint = await remove("norway.md");
		expect(await whereIs(trip)).toBe("gone from norway.md");
		const gone: NoteMark = {
			path: vaultPath("norway.md"),
			commit: checkpoint,
			goneBy: (await vault.info()).head,
		};
		await vault.restore(vaultPath("norway.md"), checkpoint, { kind: "absent" });
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIs(gone)).toBe("norway.md");
		expect(await whereIsAfterRestart(gone)).toBe("norway.md");
	});

	it("is not back when another note of its name is restored", async () => {
		await save({ "trip.md": "" });
		const first = await mark("trip.md");
		await remove("trip.md");
		await save({ "trip.md": "" });
		const second = await mark("trip.md");
		const checkpoint = await remove("trip.md");
		await vault.restore(vaultPath("trip.md"), checkpoint, { kind: "absent" });
		expect(await whereIs(first)).toBe("gone from trip.md");
		expect(await whereIs(second)).toBe("trip.md");
	});

	it("is back when its text is written again as it was, unless there was none to know it by", async () => {
		await save({ "trip.md": TRIP, "empty.md": "# Empty\n" });
		const [trip, empty] = [await mark("trip.md"), await mark("empty.md")];
		await remove("trip.md");
		await remove("empty.md");
		await save({ "trip.md": TRIP, "empty.md": "# Empty\n" });
		expect(await whereIs(trip)).toBe("trip.md");
		expect(await whereIs(empty)).toBe("gone from empty.md");
	});
});

describe("a note renamed with git", () => {
	it("is found by its text, also with a new title and a small edit", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await withGit({ "trip.md": null, "travel/trip.md": TRIP });
		expect(await whereIs(trip)).toBe("travel/trip.md");
		const edited = TRIP.replace("Trip to Norway", "Norway").replace(
			"fourth",
			"fifth",
		);
		await withGit({ "travel/trip.md": null, "norway.md": edited });
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIsAfterRestart(trip)).toBe("norway.md");
	});

	it("is found when it is short", async () => {
		await save({ "list.md": "# List\n\n- milk\n- eggs\n- bread\n" });
		const list = await mark("list.md");
		await withGit({
			"list.md": null,
			"home/list.md": "# List\n\n- milk\n- eggs\n- bread\n",
		});
		expect(await whereIs(list)).toBe("home/list.md");
	});

	it("is found with its folder, and in a chain of names within one commit", async () => {
		await save({ "travel/a.md": TRIP, "travel/b.md": SALARIES });
		const [a, b] = [await mark("travel/a.md"), await mark("travel/b.md")];
		await withGit({
			"travel/a.md": null,
			"travel/b.md": null,
			"trips/a.md": TRIP,
			"trips/b.md": SALARIES,
		});
		expect([await whereIs(a), await whereIs(b)]).toEqual([
			"trips/a.md",
			"trips/b.md",
		]);
		await withGit({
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
		await save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await withGit({ "a.md": SALARIES, "b.md": TRIP });
		expect([await whereIs(a), await whereIs(b)]).toEqual(["b.md", "a.md"]);
	});

	it("is found when a new note takes its old name in the same commit", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await withGit({ "trip.md": SALARIES, "norway.md": TRIP });
		expect(await whereIs(trip)).toBe("norway.md");
	});

	it("is told apart from the other notes of its template by its own text", async () => {
		await save({
			"monday.md": meeting({
				name: "Monday",
				own: "Anna asks for the new office keys.\n",
			}),
		});
		await save({
			"tuesday.md": meeting({
				name: "Tuesday",
				own: "The printer has to be replaced soon.\n",
			}),
		});
		const monday = await mark("monday.md");
		await withGit({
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
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await withGit({ "trip.md": SALARIES });
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("closes a note replaced by a new one from the same template", async () => {
		await save({
			"monday.md": meeting({
				name: "Monday",
				own: "Anna asks for the new office keys.\n",
			}),
		});
		await save({
			"tuesday.md": meeting({ name: "Tuesday" }),
			"weekly.md": meeting({ name: "Weekly" }),
		});
		const [monday, weekly] = [await mark("monday.md"), await mark("weekly.md")];
		await withGit({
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
		await save({
			"monday.md": meeting({ name: "Monday" }),
			"tuesday.md": meeting({ name: "Tuesday" }),
		});
		const monday = await mark("monday.md");
		await withGit({
			"monday.md": null,
			"wednesday.md": meeting({ name: "Wednesday" }),
		});
		expect(await whereIs(monday)).toBe("gone from monday.md");
	});

	it("closes a note whose text now stands in two others, or within a longer one", async () => {
		await save({ "a.md": TRIP, "b.md": SALARIES });
		const [a, b] = [await mark("a.md"), await mark("b.md")];
		await withGit({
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
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await withGit({
			"trip.md": `# Secret\n\nAnna books the cabin by the fjord, and Paul brings the boat.\n${SALARIES}`,
			"norway.md": TRIP,
		});
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("closes a note that was moved to a hidden folder, such as a trash", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await withGit({ "trip.md": null, ".trash/trip.md": TRIP });
		expect(await whereIs(trip)).toBe("gone from trip.md");
		await withGit({ "trip.md": TRIP, ".trash/trip.md": null });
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
		await save({ "trip.md": TRIP });
		await save({
			"list.md": "# List\n\n- [ ] milk\n- [ ] eggs\n- [ ] bread\n",
		});
		const [trip, list] = [await mark("trip.md"), await mark("list.md")];
		await withGit({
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
		await save({
			"monday.md": meeting({ name: "Monday" }),
			"tuesday.md": meeting({ name: "Tuesday" }),
		});
		const monday = await mark("monday.md");
		await withGit({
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
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await pullThere();
		await commitThere({ "trip.md": TRIP.replace("fourth", "fifth") });
		await rename({ "trip.md": "norway.md" });
		await pullThere();
		await pushThere();
		await vault.syncNow();
		expect(
			(await vault.read(vaultPath("norway.md"))).bytes.toString(),
		).toContain("fifth");
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await whereIsAfterRestart(trip)).toBe("norway.md");
	});

	it("closes a note that was deleted here and is only kept in part by a merge", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await pullThere();
		await commitThere({ "other.md": SALARIES });
		await remove("trip.md");
		await pullThere();
		await pushThere();
		await vault.syncNow();
		expect(await whereIs(trip)).toBe("gone from trip.md");
	});

	it("finds a note by its text after the remote's history was rewritten, and leaves it rewritten", async () => {
		await save({ "trip.md": TRIP });
		const trip = await mark("trip.md");
		await save({ "secret.md": SALARIES });
		await rename({ "trip.md": "norway.md" });
		await pullThere();
		await fixture.desktop.run(["reset", "-q", "--soft", "HEAD~3"]);
		await fixture.desktop.run(["commit", "-q", "-m", "One commit for all"]);
		await fixture.desktop.run([
			"push",
			"-q",
			"-f",
			"hub",
			"HEAD:refs/heads/main",
		]);
		await vault.syncNow();
		expect(await whereIs(trip)).toBe("norway.md");
		expect(await fixture.desktop.log()).toEqual([
			"One commit for all",
			"Seed vault",
		]);
	});

	it("follows what was renamed and deleted here while the remote moved on", async () => {
		await save({ "a.md": TRIP, "b.md": SALARIES, "empty.md": "" });
		await vault.idle();
		vault = await fixture.openVault({
			fetchIntervalMs: 0,
			pushDebounceMs: 60_000,
		});
		const marks = [
			await mark("a.md"),
			await mark("b.md"),
			await mark("empty.md"),
		];
		await rename({ "a.md": "c.md" });
		await rename({ "b.md": "a.md" });
		await rename({ "empty.md": "blank.md" });
		await rename({ "c.md": "b.md" });
		await pullThere();
		await commitThere({
			"a.md": `${TRIP}One more line from the other side.\n`,
			"new.md": "New\n",
		});
		await pushThere();
		await vault.syncNow();
		const places = [];
		for (const each of marks) places.push(await whereIs(each));
		expect(places).toEqual(["b.md", "a.md", "blank.md"]);
		expect(await whereIsAfterRestart(marks[2])).toBe("blank.md");
		expect(await fixture.desktop.log()).toContain(
			"Rename empty.md to blank.md",
		);
	});
});
