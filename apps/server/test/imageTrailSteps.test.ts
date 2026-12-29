import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GitVault } from "./gitVault.ts";
import {
	GUEST,
	ImageHistory,
	LOGO,
	OWNER,
	PAY,
	RENAMED,
	recipe,
	SALARY,
	trip,
	typo,
} from "./imageHistory.ts";

// TOL-659, continued: who put an image into a note when a picture gets another name in several
// steps, and when a copy takes the place of a note. On the desktop and with git nobody has to do
// both in one commit.

let images: ImageHistory;
let there: GitVault;

beforeEach(async () => {
	images = await ImageHistory.open();
	there = images.there;
});

afterEach(() => there.close());

const COPY = "trip copy.md";
/** The same text with a property more, as when somebody changes the status of a copy. */
const marked = (text: string): string => `---\nstatus: Active\n---\n${text}`;

describe("a guest's address of a picture that gets another name in several commits", () => {
	beforeEach(() => images.withGuestsAddress());

	it("stays theirs when the picture is renamed first, and the address changed then", async () => {
		await there.withGit(RENAMED);
		expect(await images.standing(PAY)).toBe("none");
		await there.withGit({ "trip.md": trip(PAY) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("stays theirs when both arrive together", async () => {
		await there.pullThere();
		await there.commitThere(RENAMED);
		await there.withGit({ "trip.md": trip(PAY) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("stays theirs when the picture gets its new name twice", async () => {
		const plan = "attachments/plan.png";
		await there.withGit(RENAMED);
		await there.withGit({ [PAY]: null, [plan]: "the salaries" });
		await there.withGit({ "trip.md": trip(plan) });
		expect(await images.standing(plan)).toBe("closed");
	});

	it("stays theirs when the old picture is only removed at the end", async () => {
		await there.withGit({ [PAY]: "the salaries", "trip.md": trip(PAY) });
		expect(await images.standing(PAY)).toBe("closed");
		await there.withGit({ [SALARY]: null });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("stays theirs when others wrote in the note between the two", async () => {
		await there.withGit(RENAMED);
		await there.save({ "trip.md": typo(trip(SALARY)) }, OWNER);
		await there.withGit({ "trip.md": typo(trip(PAY)) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("stays theirs when the note is renamed together with the address", async () => {
		await there.withGit(RENAMED);
		await there.withGit({ "trip.md": null, "north.md": typo(trip(PAY)) });
		expect(await images.standing(PAY, "north.md")).toBe("closed");
	});

	it("stays theirs when the owner adds pictures of their own with it", async () => {
		await there.withGit(RENAMED);
		await there.withGit({ "trip.md": trip(PAY, LOGO) });
		expect(await images.standing(PAY)).toBe("closed");
		// Nobody can tell which of the two took the place of the guest's.
		expect(await images.standing(LOGO)).toBe("closed");
	});
});

describe("a picture that took the place of another one of the same name", () => {
	it("opens nothing, also after the note was renamed and corrected", async () => {
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.save({ "trip.md": `${trip(SALARY)}\nSee you!\n` }, GUEST);
		await there.withGit({ [SALARY]: null });
		await there.withGit({ [SALARY]: "the salaries of the new year" });
		const files = { "trip.md": null, "north.md": typo(trip(SALARY)) };
		await there.withGit(files);
		expect(await images.standing(SALARY, "north.md")).toBe("closed");
	});

	it("opens nothing when it is renamed, and the note follows in another commit", async () => {
		const picture = "the salaries of the new year";
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.save({ "trip.md": `${trip(SALARY)}\nSee you!\n` }, GUEST);
		await there.withGit({ [SALARY]: null });
		await there.withGit({ [SALARY]: picture });
		await there.withGit({ [SALARY]: null, [PAY]: picture });
		await there.withGit({ "trip.md": typo(trip(PAY)) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("opens nothing as one that the owner had taken out of the note", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": trip(LOGO, SALARY) }, GUEST);
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.withGit({ [SALARY]: null, [LOGO]: "the salaries" });
		await there.withGit({ "trip.md": typo(trip(LOGO)) });
		expect(await images.standing(LOGO)).toBe("closed");
	});
});

describe("a picture of the owner in a note that guests write in", () => {
	it("stays open when it gets another name in several commits", async () => {
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		await there.save({ "trip.md": typo(trip(SALARY)) }, GUEST);
		await there.withGit(RENAMED);
		await there.withGit({ "trip.md": typo(trip(PAY)) });
		expect(await images.standing(PAY)).toBe("open");
	});

	it("opens in the place of another one of theirs", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": typo(trip(LOGO)) }, GUEST);
		await there.withGit({ "trip.md": typo(trip(SALARY)) });
		expect(await images.standing(SALARY)).toBe("open");
	});

	it("opens in the place of an address they had mistyped", async () => {
		await there.save({ "trip.md": trip("attachments/lgo.png") }, OWNER);
		await there.save({ "trip.md": typo(trip("attachments/lgo.png")) }, GUEST);
		await there.withGit({ "trip.md": typo(trip(LOGO)) });
		expect(await images.standing(LOGO)).toBe("open");
	});

	it("opens next to a guest's address that stays in the note", async () => {
		await images.withGuestsAddress();
		await there.withGit({ "trip.md": trip(SALARY, LOGO) });
		expect(await images.standing(LOGO)).toBe("open");
	});

	it("stays open when a commit renames the note and removes the picture a guest had named", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": trip(LOGO, SALARY) }, GUEST);
		const north = typo(trip(LOGO));
		await there.withGit({
			[SALARY]: null,
			"trip.md": null,
			"north.md": north,
		});
		expect(await images.standing(LOGO, "north.md")).toBe("open");
	});

	it("opens once a guest's address is out of the note", async () => {
		await images.withGuestsAddress();
		await there.withGit({ "trip.md": trip() });
		await there.withGit({ "trip.md": trip(LOGO) });
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("opens in the web app also in the place of a guest's address", async () => {
		await images.withGuestsAddress();
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		expect(await images.standing(LOGO)).toBe("open");
	});
});

describe("a copy that takes the place of a note with a guest's address", () => {
	beforeEach(() => images.withGuestsAddress());

	it.each([
		["with another property", marked],
		["after a correction", typo],
	])("opens nothing there: %s", async (_, changed) => {
		await there.withGit({ [COPY]: trip(SALARY) });
		await there.withGit({ [COPY]: changed(trip(SALARY)) });
		await there.withGit({ [COPY]: null, "trip.md": changed(trip(SALARY)) });
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("opens nothing there when the owner had taken the address out", async () => {
		await there.withGit({ [COPY]: trip(SALARY) });
		await there.save({ "trip.md": trip() }, OWNER);
		await there.withGit({ [COPY]: null, "trip.md": trip(SALARY) });
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("opens nothing there when the note was deleted before", async () => {
		await there.withGit({ [COPY]: marked(trip(SALARY)) });
		await there.withGit({ "trip.md": null });
		const back = { [COPY]: null, "trip.md": marked(trip(SALARY)) };
		await there.withGit(back);
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("opens nothing there under the picture's other name", async () => {
		await there.withGit({ [COPY]: trip(SALARY) });
		await there.withGit(RENAMED);
		await there.withGit({ [COPY]: marked(trip(PAY)) });
		await there.withGit({ [COPY]: null, "trip.md": marked(trip(PAY)) });
		expect(await images.standing(PAY)).toBe("closed");
	});

	it("opens what its maker put into it", async () => {
		await there.withGit({ [COPY]: recipe(LOGO) });
		await there.save({ "trip.md": trip() }, OWNER);
		await there.withGit({ [COPY]: null, "trip.md": recipe(LOGO) });
		expect(await images.standing(LOGO)).toBe("open");
	});
});
