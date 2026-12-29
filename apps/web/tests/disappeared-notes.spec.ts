import {
	type APIRequestContext,
	expect,
	type Locator,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";
import { deleteOpenNote, leaveNote, toast } from "./deletedNotes";
import { expectNoteOpen, OPEN_MS, openNote, ownAddress } from "./sharedNote";
import { showSidebar } from "./sidebar";
import { isPhone, isTouch, longPress } from "./touch";
import { type VaultNote, VaultNotes } from "./vaultNotes";

/**
 * TOL-671: a note that disappears takes nobody to another note. Only the person's own deletion
 * leads on to the next one (TOL-102), on a phone from the page of the deleted note. And who asks
 * for a certain note gets that one, or hears that it is missing.
 */

// The service worker would keep a copy of the page, without the vault server set below.
test.use({ serviceWorkers: "block" });
test.describe.configure({ retries: 0 });

/** Another note would be open by then. */
const SETTLED_MS = 1_500;

interface OwnNotes {
	create: (name: string) => Promise<VaultNote>;
	files: VaultNotes;
	folder: string;
	/** As the list shows them, the newest first. The other notes of the vault come below. */
	notes: [VaultNote, VaultNote, VaultNote];
}

/** Runs `check` in a vault with three notes of its own in one folder. */
async function withNotes(
	page: Page,
	request: APIRequestContext,
	testInfo: TestInfo,
	check: (own: OwnNotes) => Promise<void>,
): Promise<void> {
	const files = new VaultNotes();
	const folder = `gone-${testInfo.project.name}-${Date.now()}`;
	const create = (name: string) =>
		files.create(request, testInfo, name, folder);
	await page.addInitScript((token) => {
		window.TOLARIA_REMOTE_URL = window.location.origin;
		window.TOLARIA_REMOTE_TOKEN = token;
	}, COLLAB_TOKEN);
	try {
		const third = await create("c");
		const second = await create("b");
		const first = await create("a");
		await check({ create, files, folder, notes: [first, second, third] });
	} finally {
		await files.deleteAll(request);
	}
}

function listRow(page: Page, { path }: VaultNote): Locator {
	return page
		.getByTestId("note-list-container")
		.locator(`[data-note-path$="${path}"]`);
}

/** The next start begins with the list this browser remembers (TOL-173). */
async function expectRemembered(
	page: Page,
	note: VaultNote,
	expected = true,
): Promise<void> {
	const remembered = () =>
		page.evaluate(
			(path) =>
				new Promise<boolean>((resolve) => {
					const opening = indexedDB.open("tolaria-entries", 1);
					opening.onerror = () => resolve(false);
					opening.onsuccess = () => {
						const reading = opening.result
							.transaction("entries", "readonly")
							.objectStore("entries")
							.get("snapshot");
						reading.onerror = () => resolve(false);
						reading.onsuccess = () => {
							opening.result.close();
							resolve(JSON.stringify(reading.result ?? "").includes(path));
						};
					};
				}),
			note.path,
		);
	await expect.poll(remembered, { timeout: OPEN_MS }).toBe(expected);
}

/** Deletes a note while the app is closed, and starts it again at `address`. */
async function startWithout(
	page: Page,
	request: APIRequestContext,
	{
		files,
		goes,
		address,
	}: { files: VaultNotes; goes: VaultNote; address: string },
): Promise<void> {
	await expectRemembered(page, goes);
	await page.goto("about:blank");
	await files.delete(request, goes);
	await page.goto(address, { waitUntil: "load" });
	await expect(listRow(page, goes)).toHaveCount(0, { timeout: OPEN_MS });
}

interface Shown {
	note: string | null;
	/** Which part of the app a phone shows; elsewhere they stand side by side. */
	pane: string | null;
}

/** Nothing else opens, neither at once nor a little later. */
async function expectToStay(page: Page, shown: Shown): Promise<void> {
	const now = () =>
		page.evaluate(() => ({
			note: new URL(window.location.href).searchParams.get("note"),
			pane: document.documentElement.getAttribute("data-phone-pane"),
		}));
	await expect.poll(now, { timeout: OPEN_MS }).toEqual(shown);
	await page.waitForTimeout(SETTLED_MS);
	expect(await now()).toEqual(shown);
}

/** What a computer or tablet shows anyway: `pane` counts on a phone. */
function shownOn(testInfo: TestInfo, note: string | null, pane: string): Shown {
	return { note, pane: isPhone(testInfo) ? pane : null };
}

/** The app says that the note is missing, and shows no other one in its place. */
async function expectMissing(page: Page, testInfo: TestInfo): Promise<void> {
	await expect(toast(page)).toContainText("its file is missing or moved", {
		timeout: OPEN_MS,
	});
	await expectToStay(page, shownOn(testInfo, null, "list"));
	await expect(page.locator(".bn-editor")).toHaveCount(0);
}

async function confirmDeletion(page: Page): Promise<void> {
	await page.getByTestId("confirm-delete-btn").click();
	await expect(page.getByTestId("confirm-delete-dialog")).toHaveCount(0);
}

async function deleteFromList(
	page: Page,
	note: VaultNote,
	testInfo: TestInfo,
): Promise<void> {
	const row = listRow(page, note);
	const menu = page.getByTestId("note-list-context-menu");
	if (isTouch(testInfo)) await longPress(page, row, menu);
	else await row.click({ button: "right" });
	await menu.getByRole("button", { name: "Delete this note" }).click();
	await confirmDeletion(page);
	await expect(row).toHaveCount(0);
}

test("a start after a deletion elsewhere shows what was asked for", async ({
	page,
	request,
}, testInfo) => {
	await withNotes(page, request, testInfo, async ({ files, notes }) => {
		const [stays, ...others] = notes;
		await openNote(page, ownAddress(stays), stays);
		const starts = [
			{ address: ownAddress(stays), note: stays.path, pane: "note" },
			// A phone starts with its list, and the last note is open behind it.
			{
				address: "/",
				note: isPhone(testInfo) ? null : stays.path,
				pane: "list",
			},
		];
		for (const { address, note, pane } of starts) {
			const goes = others.shift() as VaultNote;
			await startWithout(page, request, { files, goes, address });
			await expectToStay(page, shownOn(testInfo, note, pane));
			await expectNoteOpen(page, stays);
		}
	});
});

test("a link to a note that was deleted elsewhere opens no other one", async ({
	page,
	request,
}, testInfo) => {
	await withNotes(page, request, testInfo, async ({ files, notes }) => {
		const [stays, goes] = notes;
		const address = ownAddress(goes);
		await openNote(page, address, goes);
		await startWithout(page, request, { files, goes, address });
		await expectMissing(page, testInfo);

		// The list this browser remembers knows by now, and another note was open last.
		await openNote(page, ownAddress(stays), stays);
		await expectRemembered(page, goes, false);
		await page.goto(address, { waitUntil: "load" });
		await expectMissing(page, testInfo);
	});
});

test("a link to a note that is newer than the remembered list opens it", async ({
	page,
	request,
}, testInfo) => {
	await withNotes(page, request, testInfo, async ({ create, notes }) => {
		const [open] = notes;
		await openNote(page, ownAddress(open), open);
		await expectRemembered(page, open);
		await page.goto("about:blank");
		const newer = await create("newer");
		await openNote(page, ownAddress(newer), newer);
		await expectToStay(page, shownOn(testInfo, newer.path, "note"));
	});
});

test("a note in the list that was deleted elsewhere is said to be missing", async ({
	page,
	request,
}, testInfo) => {
	await withNotes(page, request, testInfo, async ({ files, notes }) => {
		const [goes] = notes;
		const row = listRow(page, goes);
		await page.goto("/", { waitUntil: "load" });
		await expect(row).toBeVisible({ timeout: OPEN_MS });
		await files.delete(request, goes);
		await row.click();
		await expectMissing(page, testInfo);
		await expect(row).toHaveCount(0);
	});
});

test("phone: a note deleted from the list leaves the list on the screen", async ({
	page,
	request,
}, testInfo) => {
	test.skip(!isPhone(testInfo), "phone layout only");
	await withNotes(page, request, testInfo, async ({ notes }) => {
		const [other, open] = notes;
		await openNote(page, ownAddress(open), open);
		await leaveNote(page);
		for (const goes of [other, open]) {
			await deleteFromList(page, goes, testInfo);
			await expectToStay(page, { note: null, pane: "list" });
		}
	});
});

test("phone: a folder deleted with the open note leaves the sidebar on the screen", async ({
	page,
	request,
}, testInfo) => {
	test.skip(!isPhone(testInfo), "phone layout only");
	await withNotes(page, request, testInfo, async ({ folder, notes }) => {
		const [open] = notes;
		await openNote(page, ownAddress(open), open);
		await leaveNote(page);
		await showSidebar(page);
		const row = page.getByTestId(`folder-row:${folder}`);
		const menu = page.getByTestId("folder-context-menu");
		await row.scrollIntoViewIfNeeded();
		await longPress(page, row, menu);
		await menu.getByRole("button", { name: "Delete folder..." }).click();
		await confirmDeletion(page);
		await expect(row).toHaveCount(0, { timeout: OPEN_MS });
		await expectToStay(page, { note: null, pane: "navigation" });
	});
});

test("a note deleted here leads to the next one in the list", async ({
	page,
	request,
}, testInfo) => {
	await withNotes(page, request, testInfo, async ({ notes }) => {
		await page.goto("/", { waitUntil: "load" });
		const [, goes] = notes;
		await expect(listRow(page, goes)).toBeVisible({ timeout: OPEN_MS });
		const paths = await page
			.getByTestId("note-list-container")
			.locator("[data-note-path]")
			.evaluateAll((rows) =>
				rows.map((row) => row.getAttribute("data-note-path") ?? ""),
			);
		const next = paths[paths.indexOf(goes.path) + 1];
		await listRow(page, goes).click();
		await expectNoteOpen(page, goes);
		if (isPhone(testInfo)) await deleteOpenNote(page);
		else await deleteFromList(page, goes, testInfo);
		await expectToStay(page, shownOn(testInfo, next, "note"));
	});
});
