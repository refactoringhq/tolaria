import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { NoteMark } from "../src/trail/noteTrail.ts";
import { type Files, GitVault } from "./gitVault.ts";
import { markOf, meeting, placeOf, SALARIES, TRIP } from "./noteMarks.ts";

// TOL-658: a commit made with git only says what is in a file now. Whether that is still the
// note that was shared, or a new one that took its name, has to be told from the text.

let there: GitVault;

beforeEach(async () => {
	there = await GitVault.open();
});

afterEach(() => there.close());

const mark = (path: string) => markOf(there, path);
const whereIs = (note: NoteMark) => placeOf(there, note);

interface Edit {
	readonly before: string;
	/** Null when the file is gone. */
	readonly after: string | null;
	/** What else is in the vault. */
	readonly beside?: Files;
	/** What else the commit does. */
	readonly along?: Files;
}

/** Where a note is after somebody changed it with git. */
async function after({
	before,
	after: now,
	beside = {},
	along = {},
}: Edit): Promise<string> {
	await there.withGit({ "note.md": before, ...beside });
	const note = await mark("note.md");
	await there.withGit({ "note.md": now, ...along });
	return whereIs(note);
}

const LONG_SENTENCE =
	"Anna and Paul meet the people from Acme on Monday to talk about the budget and the plan for the year";
const CORRECTED = TRIP.replace("fourth", "fifth")
	.replace("Paul", "Peter")
	.replace("one dish", "two dishes")
	.replace("glacier", "lake");
/** Longer than any note that is looked at. */
const HUGE = "One line of a very long note\n".repeat(150_000);
const linesOf = (text: string, from: number, to: number): string =>
	`${text.split("\n").slice(from, to).join("\n")}\n`;
const TODOS = `- [ ] Call the bakery about the order for the summer party
- [ ] Send Maria the list of the rooms in the second building
`;
const week = (number: number, todos: string): string =>
	`# Week ${number}\n\n${TODOS}${todos}`;
const LAST_WEEK = week(51, "- [ ] Write the invitation\n- [ ] Order chairs\n");
const NEXT_WEEK = week(
	52,
	"- [ ] Talk to Paul about his notice\n- [ ] Raise for Maria: 90000\n",
);

const EDITS: Record<string, Edit> = {
	"has only a title, and gets its text": {
		before: "# Kickoff with Acme\n",
		after:
			"# Kickoff with Acme\n\n- Anna shows the plan\n- Paul asks about the budget\n",
	},
	"was made from a template, and gets a line of its own": {
		before: meeting({ name: "Monday" }),
		after: meeting({ name: "Monday", own: "Anna and Paul, and Maria.\n" }),
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
	},
	"is empty, and gets a title and its text": {
		before: "",
		after: "# Kickoff with Acme\n\n- Anna shows the plan\n",
	},
	"exists twice, and gets a correction": {
		before: TRIP,
		after: TRIP.replace("fourth", "fifth"),
		beside: { "copy.md": TRIP },
	},
	"has only a title, and gets its text while another note is deleted": {
		before: "# Kickoff with Acme\n",
		after: "# Kickoff with Acme\n\n- Anna shows the plan\n",
		beside: { "salaries.md": SALARIES },
		along: { "salaries.md": null },
	},
	"is one long sentence, and gets another word": {
		before: `# Note\n\n${LONG_SENTENCE}\n`,
		after: `# Note\n\n${LONG_SENTENCE.replace("Monday", "Tuesday")}\n`,
	},
	"gets another word in each of its sentences": {
		before: TRIP,
		after: CORRECTED,
	},
	"gets another title": {
		before: TRIP,
		after: CORRECTED.replace("Trip to Norway", "Norway"),
	},
	"keeps its title and one sentence, and gets much more text": {
		before: TRIP,
		after: `# Trip to Norway\n\nAnna books the cabin by the fjord, and Paul brings the boat.\n${"The ferry leaves at nine, and the tickets are at the harbour. ".repeat(20)}\n`,
	},
	"is a short list of which half changes": {
		before: "# List\n\n- [ ] milk\n- [ ] eggs\n- [ ] bread\n",
		after: "# List\n\n- [x] milk\n- [x] eggs\n- [ ] butter\n- [ ] coffee\n",
	},
	"is a list from which all but one entry are taken": {
		before:
			"# To do\n\n- [ ] Call the landlord\n- [ ] Buy a new lamp\n- [ ] Write to Paul\n- [ ] Cancel the gym\n",
		after: "# To do\n\n- [ ] Call the landlord\n",
	},
	"gets other properties": {
		before: meeting({ name: "Monday" }),
		after: meeting({ name: "Monday" }).replace(
			"type: Meeting",
			"type: Meeting\nstatus: done",
		),
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
	},
	"gets other line ends while a note from its template is made": {
		before: meeting({ name: "Monday" }),
		after: meeting({ name: "Monday" }).replaceAll("\n", "\r\n"),
		along: { "tuesday.md": meeting({ name: "Tuesday" }) },
	},
	"gets a correction while a copy of it is made": {
		before: TRIP,
		after: TRIP.replace("fourth", "fifth"),
		along: { "copy.md": TRIP },
	},
	"gets a paragraph of a note that is deleted": {
		before: TRIP,
		after: `${TRIP}\nWe pack warm clothes and the maps of the west coast.\n`,
		beside: {
			"packing.md":
				"# Packing\n\nWe pack warm clothes and the maps of the west coast.\n",
		},
		along: { "packing.md": null },
	},
	"has only the text of its template, and gets some together with another one":
		{
			before: meeting({ name: "Monday" }),
			after: meeting({ name: "Monday", own: "Anna and Paul, and Maria.\n" }),
			beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
			along: {
				"tuesday.md": meeting({ name: "Tuesday", own: "Nobody is missing.\n" }),
			},
		},
	"has only the text of its template, and loses a line of it": {
		before: meeting({ name: "Monday" }),
		after: meeting({ name: "Monday" }).replace(
			"\n## Open questions for the next meeting\n",
			"",
		),
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
		along: {
			"tuesday.md": meeting({ name: "Tuesday", own: "Nobody is missing.\n" }),
		},
	},
	"gets much more text while other notes are written": {
		before: TRIP,
		after: `${TRIP}\n${"The ferry leaves at nine, and the tickets are at the harbour. ".repeat(20)}\n`,
		beside: { "plan.md": "# Plan\n\nThe first draft of it.\n" },
		along: { "plan.md": "# Plan\n\nAll new.\n", "salaries.md": SALARIES },
	},
};

const REPLACED: Record<string, Edit> = {
	"all of its text under the same title": {
		before: "# Status\n\nWe are waiting for the offer.\n",
		after: "# Status\n\nMaria leaves the company in May.\n",
	},
	"the entries of a short list": {
		before: "# Shopping\n\n- [ ] milk\n- [ ] eggs\n",
		after: "# Shopping\n\n- [ ] flour\n- [ ] sugar\n",
	},
	"all but one sentence, and the title": {
		before: TRIP,
		after: `# Secret\n\nAnna books the cabin by the fjord, and Paul brings the boat.\n${SALARIES}`,
	},
	"all but one short sentence": {
		before: `# Plan\n\nWe meet on Monday.\n${linesOf(TRIP, 2, 5)}`,
		after: `# Plan\n\nWe meet on Monday.\n${linesOf(SALARIES, 2, 5)}`,
	},
	"the text of its template, and left the one word it had of its own": {
		before: meeting({ name: "Monday", own: "Anna.\n" }),
		after: `# Monday\n\nAnna.\n\n${linesOf(SALARIES, 2, 5)}`,
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
	},
	"a text without any words, and the title": {
		before: "# Party\n\n🎉🎉🎉🎉🎉🎉\n",
		after: SALARIES,
	},
	"a word that is only the beginning of another one now": {
		before: meeting({ name: "Monday", own: "Ann\n" }),
		after: meeting({
			name: "Monday",
			own: "Annual salaries: Maria gets 90000, Paul gets 70000.\n",
		}),
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
	},
	"everything but its properties": {
		before: "---\ntype: Meeting\n---\n# Note\n\nToday\n",
		after:
			"---\ntype: Meeting\n---\n# Secret\n\nToday we decided to sell the company.\n",
	},
	"a title without any text": {
		before: "# Note\n",
		after: "# Secret\n\nWe sell the company.\n",
	},
};

const TAKEN_OVER: Record<string, Edit> = {
	"moved away, and a new one begins with its only word": {
		before: "# Note\n\nToday\n",
		after: "# Secret\n\nToday we decided to sell the company to Acme.\n",
		along: { "moved.md": "# Note\n\nToday\n" },
	},
	"moved away with its title, and the new one has them, too": {
		before: "# Note\n\nToday\n",
		after: "# Note\n\nToday\n\nWe decided to sell the company to Acme.\n",
		along: { "moved.md": "# Note\n\nToday\n" },
	},
	"was archived with its last changes, and the next week begins": {
		before: LAST_WEEK,
		after: NEXT_WEEK,
		along: {
			"archive/51.md": LAST_WEEK.replace(
				"Write the invitation",
				"Write the invitation, sent to everybody on Thursday",
			).replace("Order chairs", "Order chairs, sixty of them from the hall"),
		},
	},
	"was archived as it was, and the next week begins": {
		before: LAST_WEEK,
		after: NEXT_WEEK,
		along: { "archive/51.md": LAST_WEEK },
	},
	"was archived under a title that the next week has, too": {
		before: LAST_WEEK,
		after: NEXT_WEEK.replace("Week 52", "Week 51"),
		along: { "archive.md": `# Archive\n\n${LAST_WEEK}` },
		beside: { "archive.md": "# Archive\n" },
	},
	"moved to a hidden folder, and a new one has some of its text": {
		before: TRIP,
		after: `${TRIP.split("\n").slice(0, 4).join("\n")}\n${SALARIES}`,
		along: { ".trash/note.md": TRIP },
	},
	"was empty, and another note is new": {
		before: "",
		after: "# Secret\n\nWe sell the company.\n",
		along: { "untitled.md": "" },
	},
	"had only a title, and another note was renamed to its name": {
		before: "# Meeting\n",
		after: "# Meeting\n\nMaria gets 90000 and Paul gets 70000 a year.\n",
		beside: {
			"secret.md":
				"# Meeting\n\nMaria gets 90000 and Paul gets 70000 a year.\n",
		},
		along: { "secret.md": null },
	},
	"had only a title, and another note was renamed to its name and changed": {
		before: "# Meeting\n",
		after:
			"# Meeting\n\nMaria gets 90000 and Paul gets 75000 a year, from May on.\n",
		beside: {
			"secret.md":
				"# Meeting\n\nMaria gets 90000 and Paul gets 70000 a year.\n",
		},
		along: { "secret.md": null },
	},
	"swapped its name with another one from its template": {
		before: "## Who is there\n\n## What we decided\n",
		after: "## Who is there\n\n## What we decided\n\nMaria gets 90000.\n",
		beside: {
			"other.md":
				"## Who is there\n\n## What we decided\n\nMaria gets 90000.\n",
		},
		along: { "other.md": "## Who is there\n\n## What we decided\n" },
	},
	"was replaced by a copy with other words, and a line that is private": {
		before: TRIP,
		after: `${CORRECTED}Maria does not know yet that she has to go.\n`,
		beside: {
			"private.md": `${CORRECTED}Maria does not know yet that she has to go.\n`,
		},
		along: { "private.md": null },
	},
	"was copied, and one of the two got another title": {
		before: TRIP,
		after: TRIP.replace("Trip to Norway", "Trip to Sweden"),
		along: { "copy.md": TRIP },
	},
	"was copied by half, and changed": {
		before: TRIP,
		after: `${linesOf(TRIP, 0, 5)}Everybody pays for their own way back.\n`,
		along: { "copy.md": linesOf(TRIP, 0, 4) },
	},
	"kept one sentence, and another note got a longer one": {
		before: TRIP,
		after: `# Trip to Norway\n\n${linesOf(TRIP, 4, 5)}${linesOf(SALARIES, 2, 5)}`,
		along: { "boat.md": `# Boat\n\n${linesOf(TRIP, 3, 4)}` },
	},
	"got text while a note was written that is too long to be looked at": {
		before: TRIP,
		after: CORRECTED,
		along: { "huge.md": HUGE },
	},
	"had only a title, and one that is too long to be looked at was deleted": {
		before: "# Meeting\n",
		after: "# Meeting\n\nMaria gets 90000 a year.\n",
		beside: { "huge.md": HUGE },
		along: { "huge.md": null },
	},
	"had only a title, and got what another note had": {
		before: "# Meeting\n",
		after: "# Meeting\n\nMaria gets 90000 and Paul gets 70000 a year.\n",
		beside: {
			"secret.md": "# Secret\n\nMaria gets 90000 and Paul gets 70000 a year.\n",
		},
		along: { "secret.md": "# Secret\n\nNothing is decided yet.\n" },
	},
	"was moved and changed, and had one short sentence of its own": {
		before: meeting({ name: "Monday", own: "Anna and Paul come.\n" }),
		after: null,
		beside: { "tuesday.md": meeting({ name: "Tuesday" }) },
		along: {
			"moved.md": meeting({
				name: "Monday",
				own: "Anna and Paul come.\nToday\n",
			}),
		},
	},
	"was split, and the larger half is another note now": {
		before: TRIP,
		after: `${TRIP.split("\n").slice(0, 4).join("\n")}\n`,
		along: {
			"way-back.md": `# Way back\n\n${TRIP.split("\n").slice(3).join("\n")}`,
		},
	},
};

describe("a note changed in place with git", () => {
	it.each(Object.entries(EDITS))(
		"is still the same one when it %s",
		async (_, edit) => {
			expect(await after(edit)).toBe("note.md");
		},
	);

	it.each(Object.entries(REPLACED))(
		"counts as a new one when git replaced %s",
		async (_, edit) => {
			expect(await after(edit)).toBe("gone from note.md");
		},
	);
});

describe("a note whose name a commit made with git gave to another one", () => {
	it.each(Object.entries(TAKEN_OVER))("is gone when it %s", async (_, edit) => {
		expect(await after(edit)).toBe("gone from note.md");
	});
});

describe("a note that git emptied or overwrote", () => {
	it.each([
		["emptied", ""],
		["overwrote", "<<<<<<< HEAD\nnonsense\n"],
		["replaced by another one", SALARIES],
	])("is back once git puts back what it %s", async (_, instead) => {
		await there.withGit({ "note.md": TRIP });
		const trip = await mark("note.md");
		await there.withGit({ "note.md": instead });
		expect(await whereIs(trip)).toBe("gone from note.md");
		await there.withGit({ "note.md": TRIP });
		expect(await whereIs(trip)).toBe("note.md");
		await there.restart();
		expect(await whereIs(trip)).toBe("note.md");
	});

	it("is not the other one that took its place in between", async () => {
		await there.withGit({ "note.md": TRIP });
		await there.withGit({ "note.md": SALARIES });
		const salaries = await mark("note.md");
		await there.withGit({ "note.md": TRIP });
		expect(await whereIs(salaries)).toBe("gone from note.md");
	});

	it("stays gone when hardly anything of it can be recognized", async () => {
		await there.withGit({ "note.md": "# Plan\n\ntbd\n" });
		const plan = await mark("note.md");
		await there.withGit({ "note.md": SALARIES });
		await there.withGit({ "note.md": "# Plan\n\ntbd\n" });
		expect(await whereIs(plan)).toBe("gone from note.md");
	});
});
