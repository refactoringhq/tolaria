import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as blobs from "../src/blobs.ts";
import { blobsOf } from "../src/images/fileVersions.ts";
import { ImageMentions } from "../src/images/imageMentions.ts";
import {
	imagesShown,
	NoteImages,
	vaultImage,
} from "../src/images/noteImages.ts";
import { noteCodec } from "../src/noteCodec.ts";
import { GitVault } from "./gitVault.ts";
import { HIDDEN, IN_A_SENTENCE, writtenAnew } from "./hiddenAddresses.ts";
import { SALARY } from "./imageHistory.ts";

// TOL-659: which images a note shows, by the parser the editor uses, and which ones it names. An
// image opens only where it is shown, and what is shown must always be found as named.

const PLAN = "attachments/plan.png";

/** Ways to write an image that the editor shows as a picture. */
const SHOWN = [
	`![a plan](${PLAN})`,
	`![a plan](./${PLAN})`,
	`![a plan](/${PLAN})`,
	`![a plan](${PLAN} "The plan")`,
	`![a plan][plan]\n\n[plan]: ${PLAN}`,
	`![plan]\n\n[plan]: ${PLAN}`,
	`[![a plan](${PLAN})](https://example.com)`,
	`- ![a plan](${PLAN})`,
	`- Here it is: ![a plan](${PLAN})`,
	`- One\n  - ![a plan](${PLAN})`,
	`![a tree](attachments/tree.png) ![a plan](${PLAN})`,
	"![a plan](attachments/%70lan.png)",
	"![a plan](attachments&sol;plan.png)",
	"![a plan](attachments/&#112;lan.png)",
	"![a plan](attachments\\/plan.png)",
	`<details>\n\n![a plan](${PLAN})\n\n</details>`,
];

/** Ways that show no picture, though the address is there. */
const NOT_SHOWN = [
	`Look at ![a plan](${PLAN}) here.`,
	`> ![a plan](${PLAN})`,
	`| ![a plan](${PLAN}) |\n| --- |\n| x |`,
	`<img src="${PLAN}">`,
	`\`![a plan](${PLAN})\``,
	`\`\`\`\n![a plan](${PLAN})\n\`\`\``,
	`<!-- ![a plan](${PLAN}) -->`,
	"![[plan.png]]",
	`[a plan](${PLAN})`,
	"![a plan](attachments%2Fplan.png)",
	PLAN,
];

const note = (line: string): string =>
	`---\ntype: Note\n---\n# Plan\n\nSome text.\n\n${line}\n\nThe end.\n`;

describe("the images a note shows", () => {
	it.each(SHOWN)("has the one that is written as %j", async (line) => {
		expect(await imagesShown(note(line))).toContain(PLAN);
	});

	it.each(NOT_SHOWN)("doesn’t have the one in %j", async (line) => {
		expect(await imagesShown(note(line))).not.toContain(PLAN);
	});

	it("are only images of the vault", async () => {
		const lines = [
			"![x](https://example.com/attachments/plan.png)",
			"![x](//example.com/attachments/plan.png)",
			"![x](../attachments/plan.png)",
			"![x](attachments/../private/plan.png)",
			"![x](attachments/%2e%2e/private/plan.png)",
			"![x](private/plan.png)",
			"![x](attachments/salaries.pdf)",
			"![x](attachments/salaries.md)",
			"![x](data:image/png;base64,AAAA)",
			"![x](asset://localhost/attachments/plan.png)",
		];
		expect([...(await imagesShown(note(lines.join("\n\n"))))]).toEqual([]);
	});
});

describe("an image that is shown", () => {
	it.each(SHOWN)("is also found as named: %j", (line) => {
		expect(new ImageMentions(note(line)).has(PLAN)).toBe(true);
	});

	it.each([
		["100%.png", "attachments/100%.png"],
		["a%20b.png", "attachments/a b.png"],
		["a%2520b.png", "attachments/a%20b.png"],
		["caf%C3%A9.png", "attachments/café.png"],
		["café.png", "attachments/café.png"],
		["a\\_b.png", "attachments/a_b.png"],
		["a&amp;b.png", "attachments/a&b.png"],
		["a(1).png", "attachments/a(1).png"],
		["2027//plan.png", "attachments/2027//plan.png"],
		["./plan.png", "attachments/./plan.png"],
		["PLAN.PNG", "attachments/PLAN.PNG"],
	])("is found by its name, too: %s", async (address, image) => {
		const text = note(`![a plan](attachments/${address})`);
		expect([...(await imagesShown(text))]).toEqual([image]);
		expect(new ImageMentions(text).has(image)).toBe(true);
	});
});

describe("an address in an open note", () => {
	it.each([undefined, null, 7, {}, "", "attachments", "https://x.org/a.png"])(
		"stands for no image of the vault: %j",
		(url) => {
			expect(vaultImage(url)).toBeNull();
		},
	);
});

describe("the versions of notes", () => {
	let there: GitVault;

	beforeEach(async () => {
		there = await GitVault.open();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		return there.close();
	});

	async function blobOf(content: string): Promise<string> {
		await there.save({ "plan.md": content });
		const file = { path: "plan.md", commit: await there.head() };
		const [blob] = await there.vault.readBy((repo) => blobsOf(repo, [file]));
		return blob ?? "";
	}

	const noteImages = (): NoteImages =>
		there.vault.readBy((repo) => new NoteImages(repo));

	it("say which of the images each of them names", async () => {
		const first = await blobOf(note(`![x](${PLAN})`));
		const second = await blobOf(note("![x](attachments/tree.png)"));
		const images = [PLAN, "attachments/tree.png", "attachments/none.png"];
		const named = await noteImages().named([first, second, first], images);
		expect(new Map([...named].map(([blob, set]) => [blob, [...set]]))).toEqual(
			new Map([
				[first, [PLAN]],
				[second, ["attachments/tree.png"]],
			]),
		);
	});

	it("are read once, whatever is asked about them later", async () => {
		const blob = await blobOf(note(`![x](${PLAN})`));
		const images = noteImages();
		const reading = vi.spyOn(blobs, "readBlobsInBatches");
		const asked = async (...paths: string[]): Promise<string[]> => [
			...((await images.named([blob], paths)).get(blob) ?? []),
		];
		expect(await asked(PLAN)).toEqual([PLAN]);
		expect(await asked("attachments/tree.png", PLAN)).toEqual([PLAN]);
		expect(await asked("attachments/none.png")).toEqual([]);
		expect(reading.mock.calls.flatMap(([, ids]) => [...ids])).toEqual([blob]);
	});

	it("could name anything when they are too long to be read", async () => {
		const long = await blobOf(`${"Many words. ".repeat(400_000)}\n`);
		const named = await noteImages().named([long], [PLAN]);
		expect([...(named.get(long) ?? [])]).toEqual([PLAN]);
	});

	it("are parsed once", async () => {
		const blob = await blobOf(note(`![x](${PLAN})`));
		const images = noteImages();
		const reading = vi.spyOn(images, "text");
		await Promise.all([images.shown(blob), images.shown(blob)]);
		expect([...(await images.shown(blob))]).toEqual([PLAN]);
		expect(reading).toHaveBeenCalledTimes(1);
	});

	it("are read again after that failed once", async () => {
		const blob = await blobOf(note(`![x](${PLAN})`));
		const images = noteImages();
		vi.spyOn(images, "text").mockRejectedValueOnce(new Error("no memory"));
		await expect(images.shown(blob)).rejects.toThrow("no memory");
		expect([...(await images.shown(blob))]).toEqual([PLAN]);
	});

	describe("that hide an image until they are written anew", () => {
		it.each(HIDDEN)("are found out: in %s", async (_, hidden) => {
			const text = note(hidden);
			const blob = await blobOf(text);
			const images = noteImages();
			const named = await images.named([blob], [SALARY]);
			expect([...(named.get(blob) ?? [])]).toEqual([]);
			expect((await writtenAnew(text)).length).toBeGreaterThan(0);

			expect(await images.hides({ blob, image: SALARY })).toBe(true);
			expect(await images.hides({ blob, image: PLAN })).toBe(false);
		});

		it("are written anew once, whatever is asked about them", async () => {
			const blob = await blobOf(note(IN_A_SENTENCE));
			const images = noteImages();
			const writing = vi.spyOn(noteCodec(), "canonical");
			expect(await images.hides({ blob, image: SALARY })).toBe(true);
			const times = writing.mock.calls.length;
			expect(await images.hides({ blob, image: PLAN })).toBe(false);
			expect(writing).toHaveBeenCalledTimes(times);
		});

		it("could hide anything when they are too long", async () => {
			const blob = await blobOf(`${"Many words. ".repeat(50_000)}\n`);
			const writing = vi.spyOn(noteCodec(), "canonical");
			expect(await noteImages().hides({ blob, image: PLAN })).toBe(true);
			expect(writing).not.toHaveBeenCalled();
		});

		it("could hide anything when they are different each time", async () => {
			const blob = await blobOf(note("Some words."));
			const writing = vi
				.spyOn(noteCodec(), "canonical")
				.mockImplementation(async (text) => `${text} And more.`);
			expect(await noteImages().hides({ blob, image: PLAN })).toBe(true);
			expect(writing.mock.calls.length).toBeLessThan(10);
		});
	});

	it("come a few megabytes at a time, an empty one as well", async () => {
		const empty = await blobOf("");
		const large = await blobOf("A".repeat(1_500_000));
		const other = await blobOf("B".repeat(1_500_000));
		const batches: (string | null)[][] = [];
		await there.vault.readBy(async (repo) => {
			for await (const texts of blobs.readBlobsInBatches(repo, [
				empty,
				large,
				other,
			]))
				batches.push(
					[...texts.values()].map((text) => text?.slice(0, 1) ?? null),
				);
		});
		expect(batches).toEqual([[], ["", "A"], ["B"]]);
	});
});
