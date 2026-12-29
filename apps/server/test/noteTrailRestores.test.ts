import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GitRepo } from "../src/gitRepo.ts";
import { type NoteMark, NoteTrail } from "../src/trail/noteTrail.ts";
import { GitVault } from "./gitVault.ts";
import { bringBack, markOf, placeOf, SALARIES, TRIP } from "./noteMarks.ts";

// TOL-658: this server says which version it put back. When the name belonged to several notes
// one after the other, that tells which of them is there now.

let there: GitVault;

beforeEach(async () => {
	there = await GitVault.open();
});

afterEach(() => there.close());

const mark = (path: string) => markOf(there, path);
const whereIs = (note: NoteMark) => placeOf(there, note);

const NOTE = "note.md";
const GONE = `gone from ${NOTE}`;

/** One note after the other at the same path, each with the mark somebody was given. */
async function notesInTurn(): Promise<{ trip: NoteMark; salaries: NoteMark }> {
	await there.save({ [NOTE]: TRIP });
	const trip = await mark(NOTE);
	await there.remove(NOTE);
	await there.save({ [NOTE]: SALARIES });
	return { trip, salaries: await mark(NOTE) };
}

/** Where both notes are, asked of a server that followed them and of one that starts anew. */
async function placesOf(notes: readonly NoteMark[]): Promise<string[][]> {
	const places = async () => {
		const found: string[] = [];
		for (const note of notes) found.push(await whereIs(note));
		return found;
	};
	const known = await places();
	await there.restart();
	return [known, await places()];
}

describe("a version restored where another note is", () => {
	it("belongs to those who had it, and the other note to nobody any more", async () => {
		const { trip, salaries } = await notesInTurn();
		await bringBack(there, trip);
		expect(await placesOf([trip, salaries])).toEqual([
			[NOTE, GONE],
			[NOTE, GONE],
		]);
	});

	it("goes on with the other note once that is restored, too", async () => {
		const { trip, salaries } = await notesInTurn();
		await bringBack(there, trip);
		await bringBack(there, salaries);
		expect(await placesOf([trip, salaries])).toEqual([
			[GONE, NOTE],
			[GONE, NOTE],
		]);
	});

	it("is told apart by a mark made after the restore", async () => {
		const { trip, salaries } = await notesInTurn();
		await bringBack(there, trip);
		const later = await mark(NOTE);
		await bringBack(there, salaries);
		expect(await placesOf([later, trip, salaries])).toEqual([
			[GONE, GONE, NOTE],
			[GONE, GONE, NOTE],
		]);
		await bringBack(there, later);
		expect(await placesOf([later, trip, salaries])).toEqual([
			[NOTE, NOTE, GONE],
			[NOTE, NOTE, GONE],
		]);
	});
});

describe("an earlier version of the same note", () => {
	it("is still that note when it is from before the mark", async () => {
		await there.save({ [NOTE]: "# Trip to Norway\n\nAll new.\n" });
		const first = await mark(NOTE);
		await there.save({ [NOTE]: TRIP });
		const trip = await mark(NOTE);
		await bringBack(there, first);
		expect(await placesOf([first, trip])).toEqual([
			[NOTE, NOTE],
			[NOTE, NOTE],
		]);
	});

	it("brings the note back when git had emptied it", async () => {
		await there.save({ [NOTE]: TRIP });
		const trip = await mark(NOTE);
		await there.withGit({ [NOTE]: "" });
		expect(await whereIs(trip)).toBe(GONE);
		await bringBack(there, trip);
		expect(await placesOf([trip])).toEqual([[NOTE], [NOTE]]);
	});
});

describe("a note that has the text of one that is gone", () => {
	it("is still itself when somebody wrote that text into it", async () => {
		const { trip, salaries } = await notesInTurn();
		await there.save({ [NOTE]: TRIP });
		expect(await placesOf([trip, salaries])).toEqual([
			[GONE, NOTE],
			[GONE, NOTE],
		]);
	});
});

describe("many versions of a note", () => {
	/** A server's trail that starts anew, and the commands it has git run. */
	function counted() {
		return there.vault.readBy((repo: GitRepo) => {
			const run = vi.spyOn(repo, "run");
			const commands = () => run.mock.calls.map(([[command]]) => command);
			return { trail: new NoteTrail(repo), commands };
		});
	}

	it("are followed over each commit made with git only once", async () => {
		await there.withGit({ [NOTE]: TRIP });
		const marks = [await mark(NOTE)];
		for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday"]) {
			await there.withGit({ [NOTE]: `${TRIP}\nThe ship leaves on ${day}.\n` });
			marks.push(await mark(NOTE));
		}
		const { trail, commands } = counted();
		for (const note of marks) expect(await trail.isHere(note)).toBe(true);
		const searches = commands().filter((command) => command === "grep");
		expect(searches).toHaveLength(marks.length - 1);
		const readings = commands().filter((command) => command === "log");
		expect(readings).toHaveLength(1);
	});

	it("are compared only once when they were restored again and again", async () => {
		const { trip, salaries } = await notesInTurn();
		const marks = [trip, salaries];
		for (const note of [trip, salaries, trip, salaries, trip, salaries]) {
			await bringBack(there, note);
			marks.push(await mark(NOTE));
		}
		const { trail, commands } = counted();
		const isHere: boolean[] = [];
		for (const note of marks) isHere.push(await trail.isHere(note));
		expect(isHere).toEqual(marks.map((_, index) => index % 2 === 1));
		expect(commands().length).toBeLessThan(12 * marks.length);
	});
});
