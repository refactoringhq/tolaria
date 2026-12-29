import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { settle } from "./collabHelpers.ts";
import {
	ANA,
	BEN,
	BY_BOTH,
	LOGO,
	lines,
	OpenPages,
	type Page,
	SALARY,
	UPDATE,
} from "./openPages.ts";

let pages: OpenPages;

beforeEach(async () => {
	pages = await OpenPages.start();
});

afterEach(async () => {
	await pages.stop();
});

describe("an image in a note that several people have open", () => {
	it("is known at once when the owner puts it in, and named by the commit", async () => {
		const owner = await pages.open();
		const guest = await pages.openAsGuest();

		await owner.pictures.insert(LOGO);
		await guest.pictures.insert(SALARY);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
		expect(await pages.shown()).toEqual([
			"attachments/logo.png",
			"attachments/salary.png",
		]);
		expect(await pages.save()).toBe(
			lines(BY_BOTH, "Tolaria-Image: attachments/logo.png"),
		);
		expect(await pages.brought()).toEqual([]);
	});

	it("is known when its block comes first and its address later, as with an upload", async () => {
		const owner = await pages.open();
		await owner.pictures.insert("https://example.com/loading.png");
		expect(await pages.brought()).toEqual([]);

		owner.pictures.readdress({
			from: "https://example.com/loading.png",
			to: LOGO,
		});

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("needs no list when only people of the vault wrote", async () => {
		const owner = await pages.open();
		const member = await pages.open({ writers: BEN });
		await owner.pictures.insert(LOGO);
		member.type("mentions", " Ben was here.");

		expect(await pages.save()).toBe(
			lines(
				UPDATE,
				"",
				"Co-authored-by: Ben <ben@example.com>",
				"Tolaria-Access: vault",
			),
		);
	});

	it("is a guest's when a guest puts it in, with anything they write", async () => {
		await pages.open();
		const guest = await pages.openAsGuest();
		await guest.pictures.insert(SALARY);

		expect(await pages.brought()).toEqual([]);
		expect(await pages.save()).toBe(
			lines(
				UPDATE,
				"",
				"Co-authored-by: Ana <ana@example.com>",
				"Tolaria-Access: note",
			),
		);
	});

	it("is nobody's when it is not known who put it in", async () => {
		const page = await pages.open({ writers: [] });
		await page.pictures.insert(SALARY);

		expect(await pages.brought()).toEqual([]);
		expect(await pages.save()).toBe(lines(UPDATE, "", "Tolaria-Access: note"));
	});

	it("is a guest's when one of those who brought it is a guest", async () => {
		const page = await pages.open({ writers: [...BEN, ...ANA] });
		await page.pictures.insert(SALARY);

		expect(await pages.brought()).toEqual([]);
	});

	it("has nothing of a guest who only looks at the note", async () => {
		const owner = await pages.open();
		await pages.openAsGuest();
		owner.type("mentions", " The owner was here.");

		expect(await pages.save()).toBe(UPDATE);
	});
});

describe("an image that a guest put in", () => {
	let owner: Page;

	beforeEach(async () => {
		owner = await pages.open();
		const guest = await pages.openAsGuest();
		await guest.pictures.insert(SALARY);
		await settle();
	});

	const MOVES: Array<[string, () => void]> = [
		["drags it", () => owner.pictures.drag(SALARY)],
		[
			"cuts it and pastes it",
			() => owner.pictures.paste(owner.pictures.cut(SALARY)),
		],
		[
			"deletes it and undoes that",
			() => {
				owner.pictures.cut(SALARY);
				owner.pictures.undo();
			},
		],
	];

	it.each(MOVES)("stays theirs when the owner %s", async (_name, move) => {
		move();

		expect(await pages.brought()).toEqual([]);
		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.save()).toBe(BY_BOTH);
	});

	it.each(MOVES)(
		"stays theirs when the owner %s after it was saved",
		async (_name, move) => {
			await pages.save();
			move();

			expect(await pages.brought()).toEqual([]);
		},
	);

	it("leaves its mark on the owner's save that brings it back", async () => {
		await pages.save();
		const block = owner.pictures.cut(SALARY);
		expect(await pages.save()).toBe(UPDATE);
		owner.pictures.paste(block);

		expect(await pages.brought()).toEqual([]);
		expect(await pages.save()).toBe(
			lines(UPDATE, "", "Tolaria-Access: vault, note"),
		);
	});

	it("stays theirs while the owner puts in another one", async () => {
		await owner.pictures.insert(LOGO);
		owner.pictures.drag(SALARY);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});
});

describe("an image that the owner put in", () => {
	let owner: Page;
	let guest: Page;

	beforeEach(async () => {
		owner = await pages.open();
		guest = await pages.openAsGuest();
		await owner.pictures.insert(LOGO);
		await settle();
	});

	it("stays the owner's when a guest cuts it and pastes it elsewhere", async () => {
		const block = guest.pictures.cut(LOGO);
		expect(await pages.brought()).toEqual([]);
		guest.pictures.paste(block);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("stays the owner's when both have moved it", async () => {
		guest.pictures.paste(guest.pictures.cut(LOGO));
		await settle();
		owner.pictures.paste(owner.pictures.cut(LOGO));

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
		expect(await pages.save()).toBe(
			lines(BY_BOTH, "Tolaria-Image: attachments/logo.png"),
		);
	});

	it("stays the owner's when a guest drags it after it was saved", async () => {
		await pages.save();
		guest.pictures.drag(LOGO);
		await settle();
		owner.pictures.paste(owner.pictures.cut(LOGO));

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("stays the owner's when the note is saved while a guest has it cut", async () => {
		const block = guest.pictures.cut(LOGO);
		guest.type("mentions", " Ana was here.");
		expect(await pages.save()).toBe(BY_BOTH);
		guest.pictures.paste(block);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
		expect(await pages.save()).toBe(
			lines(BY_BOTH, "Tolaria-Image: attachments/logo.png"),
		);
	});

	it("stays the owner's when they type while a guest has it cut", async () => {
		const block = guest.pictures.cut(LOGO);
		await settle();
		owner.type("mentions", " The owner types on.");
		await settle();
		guest.pictures.paste(block);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("is not the owner's any more once they took it out", async () => {
		const block = guest.pictures.cut(LOGO);
		guest.pictures.undo();
		await settle();
		owner.pictures.cut(LOGO);
		await settle();
		guest.pictures.paste(block);

		expect(await pages.shown()).toEqual(["attachments/logo.png"]);
		expect(await pages.brought()).toEqual([]);
	});

	it("gives a guest nothing when they change its address", async () => {
		guest.pictures.readdress({ from: LOGO, to: SALARY });

		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.brought()).toEqual([]);
	});

	describe("before a save that fails", () => {
		/** Does something while the note is being saved, which then fails. */
		async function failWhile(doing: () => void): Promise<void> {
			const writing = vi
				.spyOn(pages.harness.vault, "update")
				.mockImplementationOnce(async (path, produce) => {
					await produce(await pages.harness.vault.read(path));
					doing();
					await settle();
					throw new Error("the disk is full");
				});
			const session = await pages.harness.session();
			await expect(session.flush()).rejects.toThrow("the disk is full");
			writing.mockRestore();
		}

		it("is still the owner's, and named by the next one with everyone who wrote", async () => {
			guest.type("mentions", " Ana was here.");
			await settle();
			await failWhile(() => {});

			expect(await pages.brought()).toEqual(["attachments/logo.png"]);
			expect(await pages.save()).toBe(
				lines(BY_BOTH, "Tolaria-Image: attachments/logo.png"),
			);
		});

		it("is not the owner's any more when they took it out meanwhile", async () => {
			const block = guest.pictures.cut(LOGO);
			guest.pictures.undo();
			await settle();
			await failWhile(() => owner.pictures.cut(LOGO));
			guest.pictures.paste(block);

			expect(await pages.shown()).toEqual(["attachments/logo.png"]);
			expect(await pages.brought()).toEqual([]);
		});
	});
});
