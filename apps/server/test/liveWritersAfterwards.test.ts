import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { awarenessMessage } from "../../../packages/protocol/src/collabWire.ts";
import { settle } from "./collabHelpers.ts";
import {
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

describe("what a page of the owner sends for somebody else", () => {
	interface Both {
		owner: Page;
		guest: Page;
	}

	/** Both have the note open, and the server has kept what it said so far. */
	async function openBoth(): Promise<Both> {
		const owner = await pages.open();
		const guest = await pages.openAsGuest();
		owner.type("mentions", " First.");
		await pages.save();
		return { owner, guest };
	}

	/** The guest's page is gone, and the server never saved what the guest did. */
	async function loseGuest({ owner, guest }: Both): Promise<void> {
		await settle();
		guest.provider.destroy();
		await pages.harness.crash();
		await vi.waitFor(async () => {
			const { doc } = await pages.harness.session();
			expect(Y.encodeStateVector(doc)).toEqual(Y.encodeStateVector(owner.doc));
		});
	}

	it("names the guest's words as such when the server had lost them", async () => {
		const both = await openBoth();
		both.guest.type("mentions", " Ana was here.");
		await loseGuest(both);

		expect(await pages.save()).toBe(
			lines(UPDATE, "", "Tolaria-Access: vault, note"),
		);
	});

	it("stays the guest's when the server had crashed before it was saved", async () => {
		const both = await openBoth();
		await both.guest.pictures.insert(SALARY);
		await loseGuest(both);

		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.brought()).toEqual([]);
		both.owner.type("mentions", " Second.");
		expect(await pages.save()).toBe(
			lines(UPDATE, "", "Tolaria-Access: vault, note"),
		);
	});

	it("stays the guest's when the owner had moved it", async () => {
		const { owner, guest } = await openBoth();
		await guest.pictures.insert(SALARY);
		await settle();
		owner.pictures.drag(SALARY);
		await loseGuest({ owner, guest });

		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.brought()).toEqual([]);
	});

	it("stays the guest's when they had written it in the owner's name", async () => {
		const { owner, guest } = await openBoth();
		guest.doc.clientID = owner.doc.clientID;
		await guest.pictures.insert(SALARY);
		await loseGuest({ owner, guest });

		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.brought()).toEqual([]);
	});

	it("is the owner's when they wrote it while the server was away", async () => {
		const { owner } = await openBoth();
		await owner.pictures.insert(LOGO);
		await settle();
		await pages.harness.crash();
		await vi.waitFor(async () => {
			expect(await pages.harness.session()).toBeDefined();
			expect(await pages.brought()).toEqual(["attachments/logo.png"]);
		});
	});
});

describe("a page of the owner", () => {
	it("is known on a new connection while the old one hangs", async () => {
		const owner = await pages.open();
		const [hanging] = owner.sockets;
		if (hanging) hanging.toServer = () => {};
		const again = await pages.open({ doc: owner.doc });
		await again.pictures.insert(LOGO);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("is known while the person is not to be seen", async () => {
		const owner = await pages.open();
		await pages.openAsGuest();
		owner.provider.awareness.setLocalState(null);
		await settle();
		await pages.harness.restart();
		await vi.waitFor(async () => {
			expect(await pages.harness.session()).toBeDefined();
		});
		await settle();
		await owner.pictures.insert(LOGO);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});

	it("is known when a guest had called its id their own", async () => {
		const guest = await pages.openAsGuest();
		const doc = new Y.Doc();
		const claimed = new Awareness(doc);
		claimed.setLocalState({ user: { name: "Ana" } });
		guest.sockets.at(-1)?.send(awarenessMessage(claimed, [doc.clientID]));
		await settle();
		const owner = await pages.open({ doc });
		await owner.pictures.insert(LOGO);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
		claimed.destroy();
	});

	it("is still known when a guest has written in its name", async () => {
		const owner = await pages.open();
		const guest = await pages.openAsGuest();
		guest.doc.clientID = owner.doc.clientID;
		guest.type("mentions", " Ana was here.");
		await settle();
		await owner.pictures.insert(LOGO);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});
});

describe("edits that are left when nobody is there", () => {
	/** Does something after the note was read for a save, and before that is over. */
	async function saveWhile(doing: () => Promise<void>): Promise<void> {
		const { vault } = pages.harness;
		const update = vault.update.bind(vault);
		const writing = vi
			.spyOn(vault, "update")
			.mockImplementationOnce(async (...change) => {
				const result = await update(...change);
				await doing();
				await settle();
				return result;
			});
		await (await pages.harness.session()).flush();
		writing.mockRestore();
	}

	it.each([
		["the owner", () => pages.open()],
		["a guest", () => pages.openAsGuest()],
	])("count as a guest's, also those of %s", async (_name, openPage) => {
		const page = await openPage();
		page.type("mentions", " First.");
		await settle();
		await saveWhile(() => page.pictures.insert(SALARY));
		page.provider.destroy();
		await pages.harness.crash();
		const owner = await pages.open();

		expect(await pages.shown()).toEqual(["attachments/salary.png"]);
		expect(await pages.brought()).toEqual([]);
		const block = owner.pictures.cut(SALARY);
		await settle();
		owner.pictures.paste(block);
		expect(await pages.brought()).toEqual([]);
		expect(await pages.save()).toBe(
			lines(UPDATE, "", "Tolaria-Access: vault, note"),
		);
	});

	it("count as a guest's when they are only words", async () => {
		const page = await pages.open();
		page.type("mentions", " First.");
		await settle();
		await saveWhile(async () => page.type("mentions", " Second."));
		page.provider.destroy();
		await pages.harness.crash();
		await pages.open();

		expect(await pages.save()).toBe(lines(UPDATE, "", "Tolaria-Access: note"));
	});

	it("name nobody new when the note already showed the image", async () => {
		const owner = await pages.open();
		await owner.pictures.insert(LOGO);
		await settle();
		await saveWhile(async () => owner.type("mentions", " Second."));
		owner.provider.destroy();
		await pages.harness.crash();
		const again = await pages.open();
		const block = again.pictures.cut(LOGO);
		await settle();
		again.pictures.paste(block);

		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});
});

describe("a note that changes elsewhere before it is saved", () => {
	it("is written back with its images when it was deleted", async () => {
		const owner = await pages.open();
		const guest = await pages.openAsGuest();
		await owner.pictures.insert(LOGO);
		await guest.pictures.insert(SALARY);
		await settle();
		await pages.harness.fixture.desktop.commit("projects/alpha.md", null);
		await pages.harness.vault.syncNow();
		await pages.harness.vault.idle();

		const [subject, ...rest] = (await pages.lastCommit()).split("\n");
		expect(subject).toMatch(/projects\/alpha\.md$/u);
		expect(lines(UPDATE, ...rest)).toBe(
			lines(BY_BOTH, "Tolaria-Image: attachments/logo.png"),
		);
	});

	it("keeps naming its images until it is saved under its own name", async () => {
		const owner = await pages.open();
		const guest = await pages.openAsGuest();
		await owner.pictures.insert(LOGO);
		guest.type("mentions", " Ana was here.");
		await settle();
		const { desktop } = pages.harness.fixture;
		const { vault } = pages.harness;
		const update = vault.update.bind(vault);
		vi.spyOn(vault, "update").mockImplementationOnce((path, produce, writers) =>
			update(
				path,
				async (current) => {
					const content = await produce(current);
					await desktop.commit(path, "# Alpha\n\nSomething else.\n");
					return content;
				},
				writers,
			),
		);

		expect(await (await pages.harness.session()).flush()).toBe("conflict");
		expect(await pages.brought()).toEqual(["attachments/logo.png"]);
	});
});
