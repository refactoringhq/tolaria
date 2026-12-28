import {
	expect,
	type Locator,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import {
	expectNoCommand,
	openPalette,
	paletteCommands,
} from "./commandPalette";
import {
	askToDelete,
	deletedRow,
	deletedRows,
	leaveNote,
	openDeletedNotes,
	searchDeletedNotes,
	toast,
} from "./deletedNotes";
import { closeHostedPages, hostedPage } from "./hostedPage";
import { configurePage, setDeviceOnline, showNoteList } from "./offlineSession";
import {
	expectNoteOpen,
	OPEN_MS,
	openNote,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import {
	type FrontUser,
	GRANTEE,
	GUEST_USERS,
	OWNER,
	ShareFront,
} from "./shareFront";
import { OWNER_NAME, VAULT_NAME } from "./shareFrontAccounts";
import { openVaultMenu, showSidebar } from "./sidebar";
import {
	LINE,
	noteContent,
	noteExists,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";

/**
 * TOL-642: a note deleted on the web comes back with "Undo", or later from "Recently deleted",
 * with its folder and its text. Only people who may change the whole vault get any of it. The
 * front end is the stand-in of shareFront.ts, the vault server is the real one.
 */

/** Deleted 15 months before the run (seed-test-remote.ts). */
const LONG_GONE = "Old lease";
const RESTORE_COMMAND = "Restore Deleted Note";
/** So many notes that the end of the first part isn't near on any screen. */
const PART = 30;

test.describe.configure({ mode: "serial" });

const notes = new VaultNotes();
let front: ShareFront;

test.beforeAll(async ({ baseURL }) => {
	front = new ShareFront({
		previewUrl: baseURL ?? "",
		remoteUrl: REMOTE_URL,
		token: COLLAB_TOKEN,
	});
	await front.start();
});

test.afterAll(async () => {
	await front.stop();
});

test.afterEach(async ({ browser, request }) => {
	await closeHostedPages(browser);
	await front.reset();
	await notes.deleteAll(request);
});

/** Deletes the open note and waits until the server has done it. */
async function deleteOpenNote(page: Page): Promise<void> {
	const question = await askToDelete(page);
	await question.getByRole("button", { name: "Delete note" }).click();
	await expect(toast(page)).toContainText("deleted", { timeout: OPEN_MS });
}

/** With the keyboard, where there is one: a toast's button is a stop like any other. */
async function pressUndo(page: Page, { project }: TestInfo): Promise<void> {
	const undo = toast(page).getByRole("button", { name: "Undo" });
	if (project.use.hasTouch) return undo.click();
	await expect(async () => {
		await page.keyboard.press("Shift+Tab");
		await expect(undo).toBeFocused({ timeout: 50 });
	}).toPass({ intervals: [0], timeout: 7_000 });
	await page.keyboard.press("Enter");
}

async function restoreFrom(row: Locator): Promise<void> {
	await row.click();
	const preview = row.page().getByTestId("deleted-note");
	await preview.getByRole("button", { name: "Restore" }).click();
}

/** Down to its end, and no table or code gives way to make a long note fit the screen. */
async function expectWholeText(preview: Locator, end: string): Promise<void> {
	await expect(preview).toContainText(end, { timeout: OPEN_MS });
	const squeezed = await preview
		.locator(".ai-markdown > *")
		.evaluateAll((blocks) =>
			blocks
				.filter((block) => block.scrollHeight > block.clientHeight + 1)
				.map((block) => block.tagName),
		);
	expect(squeezed).toEqual([]);
}

function folderRow(page: Page, folder: string): Locator {
	return page.getByTestId(`folder-row:${folder}`);
}

/** To the letter, on the server and in the app, once the page has been loaded again. */
async function expectSameAfterReload(
	page: Page,
	note: VaultNote,
	text: string,
) {
	await page.reload({ waitUntil: "load" });
	await expectNoteOpen(page, note);
	await expect(page.locator(".bn-editor")).toContainText(
		text.split("\n").find((line) => line.startsWith(LINE)) ?? LINE,
	);
	expect(await noteContent(page.request, note)).toBe(text);
}

/** The note says this, and what is typed now reaches the server: it is live as it stands. */
async function expectLiveText(page: Page, note: VaultNote, text: string) {
	expect(await noteContent(page.request, note)).toBe(text);
	await typeAtLine(page, " And more.");
	const longer = text.replace(/^A line to share\..*$/mu, "$& And more.");
	await expect
		.poll(() => noteContent(page.request, note), { timeout: OPEN_MS })
		.toBe(longer);
	await expectSameAfterReload(page, note, longer);
}

test("Undo right after deleting brings the note back where it was, word for word", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "undo");
	const text = (await noteContent(request, note)).replace(
		LINE,
		`${LINE} Last words.`,
	);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	// Written right before, so the server may not have it in the file yet.
	await typeAtLine(page, " Last words.");

	const question = await askToDelete(page);
	await expect(question).toContainText(`Delete “${note.title}”?`);
	await expect(question).toContainText(
		"You can restore it from Recently deleted for the next 12 months.",
	);
	await shot(page, testInfo, "question");
	await question.getByRole("button", { name: "Delete note" }).click();
	await expect(toast(page)).toContainText(`“${note.title}” deleted`, {
		timeout: OPEN_MS,
	});
	expect(await noteExists(request, note)).toBe(false);
	await shot(page, testInfo, "deleted");

	await pressUndo(page, testInfo);
	await expect(toast(page)).toHaveText(`“${note.title}” is back in sharing`);
	await expectNoteOpen(page, note);
	await shot(page, testInfo, "back");
	await expectLiveText(page, note, text);
});

test("Recently deleted shows a deleted note and restores it with its folder and text", async ({
	browser,
	request,
}, testInfo) => {
	const folder = `${testInfo.project.name}-workshop`;
	const note = await notes.create(request, testInfo, "restore", folder);
	const text = await noteContent(request, note);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	await deleteOpenNote(page);
	// It was the only note in its folder, which is gone with it.
	await page.goto("/", { waitUntil: "load" });
	await showSidebar(page);
	await expect(folderRow(page, "projects")).toBeVisible();
	await expect(folderRow(page, folder)).toHaveCount(0);

	await openDeletedNotes(page);
	const row = deletedRow(page, note.title);
	await expect(row).toContainText(/Deleted by you on [A-Z][a-z]+ \d{1,2}$/u);
	await shot(page, testInfo, "list");
	await row.click();
	const preview = page.getByTestId("deleted-note");
	await expect(preview).toContainText(LINE, { timeout: OPEN_MS });
	await expect(preview).toContainText("Deleted by you on");
	await shot(page, testInfo, "preview");

	await preview.getByRole("button", { name: "Restore" }).click();
	await expect(toast(page)).toHaveText(`“${note.title}” is back in ${folder}`, {
		timeout: OPEN_MS,
	});
	await expectNoteOpen(page, note);
	await expect(preview).toHaveCount(0);
	await expect(page.getByTestId("deleted-notes-list")).toHaveCount(0);
	await shot(page, testInfo, "restored");
	await expectLiveText(page, note, text);
	await leaveNote(page);
	await showSidebar(page);
	await expect(folderRow(page, folder)).toBeVisible();
});

test("a note from the top of the vault is restored there, below the vault's own name", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "top", "");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	await deleteOpenNote(page);
	await openDeletedNotes(page);
	await restoreFrom(deletedRow(page, note.title));
	await expect(toast(page)).toHaveText(`“${note.title}” is back`, {
		timeout: OPEN_MS,
	});
	await expectNoteOpen(page, note);
	await shot(page, testInfo, "top");
	await leaveNote(page);
	await expect(page.getByRole("heading", { name: VAULT_NAME })).toBeVisible();
});

test("the list goes back 12 months, and without a limit on Pro", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "months");
	await notes.delete(request, note);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await page.goto("/", { waitUntil: "load" });
	await openDeletedNotes(page);
	await expect(deletedRow(page, note.title)).toBeVisible({ timeout: OPEN_MS });
	await searchDeletedNotes(page, LONG_GONE);
	await expect(page.getByText("No matching notes")).toBeVisible({
		timeout: OPEN_MS,
	});

	front.setHistoryMonths(null);
	await page.goto("/", { waitUntil: "load" });
	await openDeletedNotes(page);
	await expect(deletedRow(page, note.title)).toBeVisible({ timeout: OPEN_MS });
	await searchDeletedNotes(page, LONG_GONE);
	await expect(deletedRow(page, LONG_GONE)).toContainText(/, \d{4}$/u, {
		timeout: OPEN_MS,
	});
	await shot(page, testInfo, "without-a-limit");

	await deletedRow(page, LONG_GONE).click();
	await expectWholeText(page.getByTestId("deleted-note"), "Key 40");
	await shot(page, testInfo, "long");
});

test("a long list grows while scrolling, and a search looks through all of it", async ({
	browser,
	request,
}, testInfo) => {
	const many = await notes.deleteMany(request, testInfo, 2 * PART + 5);
	const last = many.at(-1)?.title ?? "";
	front.setDeletedNotesPart(PART);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	const rows = deletedRows(page);
	await page.goto("/", { waitUntil: "load" });
	await openDeletedNotes(page);
	await expect(rows).toHaveCount(PART, { timeout: OPEN_MS });
	await expect(rows.first()).toContainText(many.at(0)?.title ?? "");
	await shot(page, testInfo, "first-part");
	// Nothing more was loaded meanwhile: the list's end is still far.
	expect(await rows.count()).toBe(PART);

	await rows.last().scrollIntoViewIfNeeded();
	await expect(rows).toHaveCount(2 * PART);
	await expect(deletedRow(page, last)).toHaveCount(0);
	await rows.last().scrollIntoViewIfNeeded();
	await deletedRow(page, last).scrollIntoViewIfNeeded();
	await shot(page, testInfo, "last-of-many");

	await page.goto("/", { waitUntil: "load" });
	await openDeletedNotes(page);
	await expect(rows).toHaveCount(PART, { timeout: OPEN_MS });
	await searchDeletedNotes(page, last);
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText(last);
});

test("a member who can edit finds what the owner deleted, with the command, too", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "member");
	const member: FrontUser = GRANTEE;
	front.share(member, "*", "editor");
	await notes.delete(request, note);
	const page = await hostedPage({ browser, testInfo, front, user: member });
	await page.goto("/vaults/v_e2e/", { waitUntil: "load" });
	await expect(page.locator(".app")).toBeVisible({ timeout: OPEN_MS });

	await expect(async () => {
		const search = await openPalette(page);
		await search.fill(RESTORE_COMMAND);
		await paletteCommands(page)
			.filter({ hasText: RESTORE_COMMAND })
			.click({ timeout: 1_000 });
	}).toPass({ timeout: OPEN_MS });
	await expect(deletedRow(page, note.title)).toContainText(
		`Deleted by ${OWNER_NAME} on`,
		{ timeout: OPEN_MS },
	);
});

test("the owner finds what a member deleted, under the member's name, and restores it", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "named");
	front.share(GRANTEE, "*", "editor");
	const visit = { browser, testInfo, front };
	const member = await hostedPage({ ...visit, user: GRANTEE });
	await openNote(member, sharedAddress(note), note);
	await deleteOpenNote(member);
	await openDeletedNotes(member);
	await expect(deletedRow(member, note.title)).toContainText(
		"Deleted by you on",
		{ timeout: OPEN_MS },
	);

	const owner = await hostedPage({ ...visit, user: OWNER });
	await owner.goto("/", { waitUntil: "load" });
	await openDeletedNotes(owner);
	const row = deletedRow(owner, note.title);
	await expect(row).toContainText(`Deleted by ${GRANTEE.github} on`, {
		timeout: OPEN_MS,
	});
	await restoreFrom(row);
	await expect(toast(owner)).toHaveText(`“${note.title}” is back in sharing`, {
		timeout: OPEN_MS,
	});
	await expectNoteOpen(owner, note);
});

test("a newer note in the old place stays as it is, after Undo and after Restore", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "taken");
	const text = await noteContent(request, note);
	const later = await notes.create(request, testInfo, "taken-later");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	await deleteOpenNote(page);
	const newer = await notes.takePlaceOf(request, note);
	await toast(page).getByRole("button", { name: "Undo" }).click();
	await expect(toast(page)).toHaveText(
		`There is a note in its place now, so “${note.title}” is back as a copy.`,
		{ timeout: OPEN_MS },
	);
	await expectNoteOpen(page, note);
	await shot(page, testInfo, "copy");
	const copy = await notes.copyOf(request, note);
	expect(await noteContent(request, copy)).toBe(text);
	expect(await noteContent(request, note)).toBe(newer);

	await notes.delete(request, later);
	await openDeletedNotes(page);
	const row = deletedRow(page, later.title);
	await expect(row).toBeVisible({ timeout: OPEN_MS });
	await notes.takePlaceOf(request, later);
	await restoreFrom(row);
	await expect(toast(page)).toHaveText(
		`There is a note in its place now, so “${later.title}” wasn’t restored.`,
		{ timeout: OPEN_MS },
	);
	await shot(page, testInfo, "not-restored");
	expect(await noteContent(request, later)).toBe(newer);
});

test("Undo without a connection keeps the note on this device and sends it later", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "offline");
	const text = await noteContent(request, note);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await configurePage(page, true);
	await openNote(page, ownAddress(note), note);
	await deleteOpenNote(page);
	const undo = toast(page).getByRole("button", { name: "Undo" });
	await expect(undo).toBeVisible({ timeout: OPEN_MS });

	front.disconnect();
	await setDeviceOnline(page, false);
	await undo.click();
	await expect(toast(page)).toHaveText(`“${note.title}” is back in sharing`);
	await expectNoteOpen(page, note);
	expect(await noteExists(request, note)).toBe(false);

	front.reconnect();
	await setDeviceOnline(page, true);
	await expect
		.poll(() => noteExists(request, note), { timeout: OPEN_MS })
		.toBe(true);
	await expectSameAfterReload(page, note, text);
});

/** Neither the vault's menu, where there is one, nor the palette leads to deleted notes. */
async function expectNoDeletedNotes(page: Page, hasVaultMenu: boolean) {
	const search = await openPalette(page);
	await search.fill("dark mode");
	await expect(
		paletteCommands(page).filter({ hasText: "Use Dark Mode" }),
	).toBeVisible();
	await expectNoCommand(page, search, RESTORE_COMMAND);
	await page.keyboard.press("Escape");
	if (!hasVaultMenu) {
		await expect(page.getByTestId("status-vault-trigger")).toHaveCount(0);
		return;
	}
	await showNoteList(page);
	const menu = await openVaultMenu(page);
	await expect(menu.getByTestId("vault-menu-current")).toBeVisible();
	await expect(menu.getByText("Recently deleted")).toHaveCount(0);
}

test("nobody else is offered deleted notes: viewers, guests, link visitors, an ended vault", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "others");
	const guest = GUEST_USERS.at(0) as FrontUser;
	front.share(GRANTEE, "*", "viewer");
	front.share(guest, note.path, "editor");
	const visit = { browser, testInfo, front };

	const viewer = await hostedPage({ ...visit, user: GRANTEE });
	await openNote(viewer, sharedAddress(note), note);
	await expectNoDeletedNotes(viewer, true);

	const guestPage = await hostedPage({ ...visit, user: guest });
	await openNote(guestPage, sharedAddress(note), note);
	await expectNoDeletedNotes(guestPage, false);
	const list = await guestPage.request.get("/vaults/v_e2e/v1/deleted");
	expect(list.status()).toBe(403);

	const address = front.openLinkTo(note.path, "editor");
	const visitor = await hostedPage({ ...visit, user: null });
	await openNote(visitor, address, note);
	await expectNoDeletedNotes(visitor, false);

	front.setSubscription("ended");
	const owner = await hostedPage({ ...visit, user: OWNER });
	await openNote(owner, ownAddress(note), note);
	await expectNoDeletedNotes(owner, true);
});
