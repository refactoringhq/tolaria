import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CommitWriters } from "../src/commitWriters.ts";
import { vaultPath } from "../src/paths.ts";
import type { GitVault } from "./gitVault.ts";
import {
	GUEST,
	ImageHistory,
	LOGO,
	MEMBER,
	OWNER,
	recipe,
	SALARY,
	showing,
	trip,
	typo,
} from "./imageHistory.ts";

// TOL-659: people who were given one note see the images in it, but only those that somebody of
// the vault put there. These tests are about who that was: a guest can write the address of any
// file into the note, and later the owner saves, moves or restores the note with that address.

let images: ImageHistory;
let there: GitVault;

beforeEach(async () => {
	images = await ImageHistory.open();
	there = images.there;
});

afterEach(() => there.close());

describe("an image that somebody of the vault put into a note", () => {
	it("belongs to it, whether the owner, a member or the desktop wrote it", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "bread.md": recipe(LOGO) }, MEMBER);
		await there.withGit({ "tour.md": trip(LOGO) });
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(LOGO, "bread.md")).toBe("open");
		expect(await images.standing(LOGO, "tour.md")).toBe("open");
		expect(await images.standing(SALARY)).toBe("none");
	});

	it("still does while a guest edits the note, also when they cut the image and paste it back", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": typo(trip(LOGO)) }, GUEST);
		expect(await images.standing(LOGO)).toBe("open");
		await there.save({ "trip.md": trip() }, GUEST);
		await there.save({ "trip.md": trip(LOGO) }, GUEST);
		expect(await images.standing(LOGO)).toBe("open");
	});

	it("no longer does once somebody of the vault took it out", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": trip() }, OWNER);
		expect(await images.standing(LOGO)).toBe("none");
		await there.save({ "trip.md": trip(LOGO) }, GUEST);
		expect(await images.standing(LOGO)).toBe("closed");
	});

	it("still does wherever the note goes through this server", async () => {
		await there.save({ "plans/trip.md": trip(LOGO) }, OWNER);
		await there.rename({ "plans/trip.md": "plans/norway.md" });
		await there.vault.renameFolder(vaultPath("plans"), vaultPath("travel"));
		await there.rename({ "travel/norway.md": "trip.md" });
		expect(await images.standing(LOGO)).toBe("open");
		const checkpoint = await there.remove("trip.md");
		expect(await images.standing(LOGO)).toBe("none");
		await images.restore({ checkpoint });
		expect(await images.standing(LOGO)).toBe("open");
	});

	it("still does wherever the note goes with git", async () => {
		await there.save({ "trip.md": trip(LOGO), "bread.md": recipe() }, OWNER);
		await there.withGit({ "trip.md": null, "norway.md": trip(LOGO) });
		expect(await images.standing(LOGO, "norway.md")).toBe("open");
		await there.withGit({ "norway.md": recipe(), "bread.md": trip(LOGO) });
		expect(await images.standing(LOGO, "bread.md")).toBe("open");
		expect(await images.standing(LOGO, "norway.md")).toBe("none");
		await there.withGit({ "bread.md": null });
		await there.withGit({ "bread.md": typo(trip(LOGO)) });
		expect(await images.standing(LOGO, "bread.md")).toBe("open");
	});
});

/** What can happen to a note, and where it is afterwards. */
type Way = () => Promise<string>;

const WAYS: Record<string, Way> = {
	"fixes a typo": async () => {
		await there.save({ "trip.md": typo(trip(SALARY)) }, OWNER);
		return "trip.md";
	},
	"fixes a typo on the desktop": async () => {
		await there.withGit({ "trip.md": typo(trip(SALARY)) });
		return "trip.md";
	},
	"takes it out and puts it back": async () => {
		await there.save({ "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		return "trip.md";
	},
	"takes it out and restores the note as it was": async () => {
		const checkpoint = await there.head();
		await there.save({ "trip.md": trip() }, OWNER);
		await images.restore({ checkpoint });
		return "trip.md";
	},
	"renames the note": async () => {
		await there.rename({ "trip.md": "norway.md", "norway.md": "north.md" });
		return "north.md";
	},
	"renames its folder": async () => {
		await there.rename({ "trip.md": "plans/trip.md" });
		await there.vault.renameFolder(vaultPath("plans"), vaultPath("travel"));
		return "travel/trip.md";
	},
	"deletes the note and restores it": async () => {
		const checkpoint = await there.remove("trip.md");
		await images.restore({ checkpoint });
		return "trip.md";
	},
	"deletes the note and writes it again": async () => {
		await there.remove("trip.md");
		await there.save({ "trip.md": trip(SALARY) }, OWNER);
		return "trip.md";
	},
	"moves the note with git": async () => {
		await there.withGit({ "trip.md": null, "old/trip.md": trip(SALARY) });
		return "old/trip.md";
	},
	"moves and changes the note with git": async () => {
		const files = { "trip.md": null, "old/trip.md": typo(trip(SALARY)) };
		await there.withGit(files);
		return "old/trip.md";
	},
	"swaps two notes with git": async () => {
		await there.withGit({ "trip.md": recipe(), "bread.md": trip(SALARY) });
		return "bread.md";
	},
	"swaps and changes two notes with git": async () => {
		const files = { "trip.md": recipe(), "bread.md": typo(trip(SALARY)) };
		await there.withGit(files);
		return "bread.md";
	},
	"moves the picture into another note with git": async () => {
		await there.withGit({ "trip.md": trip(), "bread.md": recipe(SALARY) });
		return "bread.md";
	},
};

describe("an image whose address a guest wrote into a note", () => {
	beforeEach(() => images.withGuestsAddress());

	it("does not belong to it", async () => {
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it.each(Object.entries(WAYS))(
		"does not belong to it when the owner %s",
		async (_way, go) => {
			const path = await go();
			expect(await images.standing(SALARY, path)).toBe("closed");
		},
	);
});

describe("an address in a form that shows no image", () => {
	const HIDDEN = {
		"as code": `\`${SALARY}\``,
		"as a wikilink": "![[salary.png]] and ![[attachments/salary.png]]",
		"in a sentence": `Look at ![this](${SALARY}) here.`,
		"with other signs": "![x](attachments%2Fs&#97;lary.png) or so",
		"in a comment": `<!-- ${SALARY} -->`,
	};

	it.each(Object.entries(HIDDEN))(
		"is a guest's as well when they wrote it %s",
		async (_form, words) => {
			await there.save({ "trip.md": trip() }, OWNER);
			await there.save({ "trip.md": `${trip()}\n${words}\n` }, GUEST);
			await there.withGit({ "trip.md": trip(SALARY) });
			expect(await images.standing(SALARY)).toBe("closed");
		},
	);

	it.each(Object.entries(HIDDEN))(
		"brings in no image when somebody of the vault wrote it %s",
		async (_form, words) => {
			await there.save({ "trip.md": `${trip()}\n${words}\n` }, OWNER);
			expect(await images.standing(SALARY)).toBe("none");
			await there.save({ "trip.md": trip(SALARY) }, GUEST);
			expect(await images.standing(SALARY)).toBe("closed");
		},
	);
});

describe("a save that several people wrote", () => {
	const both = (...images: string[]): CommitWriters => [
		{ ...OWNER[0], images },
		...GUEST,
	];

	it("brings in only the images that somebody of the vault is known to have put there", async () => {
		await there.save({ "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": trip(LOGO, SALARY) }, both(LOGO));
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("keeps an image that was in the note", async () => {
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		await there.save({ "trip.md": typo(trip(LOGO)) }, both());
		expect(await images.standing(LOGO)).toBe("open");
	});
});

describe("one commit that changes many notes", () => {
	it("leaves an image open where the owner put it, and closed where a guest did", async () => {
		await there.save(
			{ "trip.md": trip(LOGO), "bread.md": recipe(LOGO) },
			OWNER,
		);
		await there.save({ "list.md": "# List\n" }, OWNER);
		await there.save({ "list.md": showing(LOGO) }, GUEST);
		await there.withGit({
			"trip.md": typo(trip(LOGO)),
			"bread.md": `${recipe(LOGO)}\nEnjoy.\n`,
			"list.md": `${showing(LOGO)}\nMore.\n`,
		});
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(LOGO, "bread.md")).toBe("open");
		expect(await images.standing(LOGO, "list.md")).toBe("closed");
	});

	it("closes an image where the note may have got a guest's text in exchange", async () => {
		const other = trip(SALARY).replace("Bergen", "Stavanger");
		await there.save({ "bread.md": recipe(SALARY) }, OWNER);
		await there.save({ "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": other }, GUEST);
		await there.withGit({
			"trip.md": `${recipe(SALARY)}\nEnjoy.\n`,
			"bread.md": typo(other),
		});
		expect(await images.standing(SALARY, "bread.md")).toBe("closed");
		expect(await images.standing(SALARY)).toBe("closed");
	});
});
