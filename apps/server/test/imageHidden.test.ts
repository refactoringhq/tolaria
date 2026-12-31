import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NoteImages } from "../src/images/noteImages.ts";
import type { GitVault } from "./gitVault.ts";
import { HIDDEN, IN_A_SENTENCE, writtenAnew } from "./hiddenAddresses.ts";
import {
	GUEST,
	ImageHistory,
	LOGO,
	OWNER,
	recipe,
	SALARY,
	trip,
	typo,
} from "./imageHistory.ts";

// TOL-659, continued: what a guest hides in a note. The note shows no picture and its text says
// nothing about one, until somebody of the vault edits the line and the server writes it anew.
// Then it looks as if they had put the picture in.

let images: ImageHistory;
let there: GitVault;

beforeEach(async () => {
	images = await ImageHistory.open();
	there = images.there;
});

afterEach(() => {
	vi.restoreAllMocks();
	return there.close();
});

/** A note with the salaries hidden in it, and the same once it shows them. */
const HIDING = `${trip()}\n${IN_A_SENTENCE}\n`;
const shown = async (): Promise<string> =>
	(await writtenAnew(HIDING)).at(-1) ?? "";

/** They take one, two and three times until they are a picture. The others are in noteImages.test.ts. */
const SOME = HIDDEN.filter(([hidden]) =>
	["a formula in a sentence", "a comment", "a file"].includes(hidden),
);

describe("an address that a guest hid", () => {
	it.each(SOME)(
		"stays theirs once it is written out: in %s",
		async (_, hidden) => {
			const hiding = `${trip()}\n${hidden}\n`;
			const forms = await writtenAnew(hiding);
			const last = forms.at(-1) ?? "";
			const notes = ["once.md", "often.md", "desktop.md"];
			for (const path of notes) {
				await there.save({ [path]: trip() }, OWNER);
				await there.save({ [path]: hiding }, GUEST);
				expect(await images.standing(SALARY, path)).toBe("none");
			}

			await there.save({ "once.md": last }, OWNER);
			for (const form of forms) await there.save({ "often.md": form }, OWNER);
			await there.withGit({ "desktop.md": last });

			for (const path of notes)
				expect(await images.standing(SALARY, path)).toBe("closed");
		},
	);

	it("is the owner's when they wrote it themselves", async () => {
		await there.save({ "trip.md": HIDING }, OWNER);
		await there.save({ "trip.md": await shown() }, OWNER);
		expect(await images.standing(SALARY)).toBe("open");
	});
});

describe("an address that a guest hid stays theirs", () => {
	beforeEach(async () => {
		await there.save({ "trip.md": trip(), "bread.md": recipe() }, OWNER);
		await there.save({ "trip.md": HIDING }, GUEST);
	});

	it("when others wrote in the note since", async () => {
		await there.save({ "trip.md": typo(HIDING) }, OWNER);
		await there.withGit({ "trip.md": HIDING });
		await there.save({ "trip.md": await shown() }, OWNER);
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("when the note was deleted and restored", async () => {
		const checkpoint = await there.head();
		await there.remove("trip.md");
		await images.restore({ checkpoint });
		await there.save({ "trip.md": await shown() }, OWNER);
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("when the note was deleted and came back with git", async () => {
		await there.withGit({ "trip.md": null });
		await there.withGit({ "trip.md": HIDING });
		await there.withGit({ "trip.md": await shown() });
		expect(await images.standing(SALARY)).toBe("closed");
	});

	it("when this server renamed the note", async () => {
		await there.rename({ "trip.md": "north.md" });
		await there.save({ "north.md": await shown() }, OWNER);
		expect(await images.standing(SALARY, "north.md")).toBe("closed");
	});

	it("when git renamed the note", async () => {
		await there.withGit({ "trip.md": null, "north.md": HIDING });
		await there.withGit({ "north.md": await shown() });
		expect(await images.standing(SALARY, "north.md")).toBe("closed");
	});

	it("when git renamed the note and wrote it anew in one commit", async () => {
		await there.withGit({ "trip.md": null, "north.md": await shown() });
		expect(await images.standing(SALARY, "north.md")).toBe("closed");
	});

	it("when the note was put into another one", async () => {
		const together = `${recipe()}\n${IN_A_SENTENCE}\n`;
		await there.withGit({ "trip.md": null, "bread.md": together });
		const forms = await writtenAnew(together);
		await there.save({ "bread.md": forms.at(-1) ?? "" }, OWNER);
		expect(await images.standing(SALARY, "bread.md")).toBe("closed");
	});

	it("when the desktop put another version next to it", async () => {
		await there.pullThere();
		await there.commitThere({ "bread.md": `${recipe()}\nMore salt.\n` });
		await there.save({ "trip.md": typo(HIDING) }, GUEST);
		await there.pullThere();
		await there.commitThere({ "trip.md": typo(await shown()) });
		await there.pushThere();
		await there.vault.syncNow();
		expect(await images.standing(SALARY)).toBe("closed");
	});
});

describe("a picture that people of the vault add to a note guests write in", () => {
	/** What many notes have, in the forms people write it in. */
	const FORMULAS = `${trip()}
The area is $a^2$, see \`area.png\` and [the \`source\`](https://example.com/area.png?a=1&b=2).

$$
E = mc^2
$$

\`\`\`mermaid
graph TD
  A --> B
\`\`\`

<!-- To do: more words --> R&amp;D, [[bread]] and &copy; 2027
`;

	it("is there for guests, also next to formulas, links and code", async () => {
		await there.save({ "trip.md": trip(), "bread.md": recipe() }, OWNER);
		await there.save({ "trip.md": FORMULAS, "bread.md": FORMULAS }, GUEST);
		const withLogo = `${FORMULAS}\n![a picture](${LOGO})\n`;
		await there.save({ "trip.md": withLogo }, OWNER);
		await there.withGit({ "bread.md": withLogo });
		expect(await images.standing(LOGO)).toBe("open");
		expect(await images.standing(LOGO, "bread.md")).toBe("open");
	});

	it("stays closed when nobody can tell what a guest hid there", async () => {
		const long = `${trip()}\n${"Many words. ".repeat(50_000)}\n`;
		await there.save({ "trip.md": trip() }, OWNER);
		await there.save({ "trip.md": long }, GUEST);
		await there.save({ "trip.md": `${long}\n![](${LOGO})\n` }, OWNER);
		expect(await images.standing(LOGO)).toBe("closed");
	});

	it("isn't looked for in what only people of the vault wrote", async () => {
		const looking = vi.spyOn(NoteImages.prototype, "hides");
		await there.save({ "trip.md": trip() }, OWNER);
		await there.withGit({ "trip.md": typo(trip()) });
		await there.save({ "trip.md": trip(LOGO) }, OWNER);
		expect(await images.standing(LOGO)).toBe("open");
		expect(looking).not.toHaveBeenCalled();
	});
});
