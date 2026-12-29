import { expect, type Locator, type Page, test } from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import {
	deletedRow,
	deleteOpenNote,
	openDeletedNotes,
	pressUndo,
	restoreFrom,
} from "./deletedNotes";
import { closeHostedPages, type HostedVisit, hostedPage } from "./hostedPage";
import {
	closeShareDialog,
	expectNoteGone,
	expectNoteOpen,
	expectNoteRole,
	expectReadOnly,
	OPEN_MS,
	openNote,
	openShareDialog,
	openTheList,
	ownAddress,
	sharedAddress,
	sharedRows,
	typeAtLine,
} from "./sharedNote";
import { GRANTEE, OWNER, ShareFront } from "./shareFront";
import { LINK_OFF_TITLE } from "./shareFrontPages";
import {
	LINE,
	noteContent,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";

/**
 * TOL-658: what is shared is the note and not its path. Whoever was given one keeps it when it is
 * renamed or moved. Nobody gets what comes to its old place, and a deleted note is shared with
 * nobody until it is restored. The front end is the stand-in of shareFront.ts, which asks the real
 * vault server where the notes are, as the hosted one does.
 */

test.describe.configure({ mode: "serial" });

let front: ShareFront;
const notes = new VaultNotes();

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
	await notes.deleteAll(request);
	await front.reset();
});

/** A page of its own for each person, all with the same front. */
function pagesOf(visit: Omit<HostedVisit, "front" | "user">) {
	return {
		guest: () => hostedPage({ ...visit, front, user: GRANTEE }),
		owner: () => hostedPage({ ...visit, front, user: OWNER }),
		visitor: () => hostedPage({ ...visit, front, user: null }),
	};
}

/** Behind the last word, also on a phone, where a long title takes two lines. */
async function clickAtTheEnd(text: Locator) {
	const box = await text.boundingBox();
	if (!box) throw new Error("The text to click at isn't on the page");
	await text.click({ position: { x: box.width - 2, y: box.height - 4 } });
	await text.page().keyboard.press("End");
}

/** A phone has no room for the file's name: there another device changes it. */
function renameElsewhere(page: Page, note: VaultNote, path: string) {
	return notes.rename(page.request, note, path);
}

async function renameFile(page: Page, note: VaultNote, path: string) {
	await page.getByTestId("breadcrumb-filename-trigger").dblclick();
	const name = page.getByTestId("breadcrumb-filename-input");
	await name.fill(path.slice(path.lastIndexOf("/") + 1, -".md".length));
	await name.press("Enter");
	await expect
		.poll(() => decodeURIComponent(page.url()), { timeout: OPEN_MS })
		.toContain(path);
	return notes.changed(note, { path });
}

/** The owner changes the title and the file's name, as one does with a note that is about something else now. */
async function renameInTheApp(
	page: Page,
	note: VaultNote,
	addition: string,
): Promise<VaultNote> {
	await clickAtTheEnd(page.locator(".bn-editor h1").first());
	await page.keyboard.type(` ${addition}`);
	const title = `${note.title} ${addition}`;
	await expect
		.poll(() => noteContent(page.request, note), { timeout: OPEN_MS })
		.toContain(`# ${title}\n`);

	const onPhone = test.info().project.name.startsWith("iphone");
	const rename = onPhone ? renameElsewhere : renameFile;
	const path = note.path.replace(/\.md$/u, `-${addition}.md`);
	return rename(page, notes.changed(note, { title }), path);
}

async function expectSharedAs(page: Page, note: VaultNote, role: string) {
	await expectNoteOpen(page, note);
	await expectNoteRole(page, role);
	expect(decodeURIComponent(page.url())).toContain(note.path);
}

/** Asks for the file itself, past what the page shows: whoever isn't given it learns nothing of it. */
async function expectClosed(page: Page, { path }: VaultNote) {
	const { pathname } = new URL(page.url());
	const answer = await page.request.get(`${pathname}v1/files/${path}`);
	expect([403, 404]).toContain(answer.status());
	expect(await answer.text()).not.toContain("# ");
}

async function expectListed(page: Page, { title }: VaultNote) {
	await expect(sharedRows(page)).toHaveCount(1);
	await expect(sharedRows(page)).toContainText(title);
}

test("a guest goes on in a note that is renamed, and finds it under its new name", async ({
	browser,
	request,
}, testInfo) => {
	const pages = pagesOf({ browser, testInfo });
	const note = await notes.create(request, testInfo, "plan");
	front.share(GRANTEE, note.path, "editor");
	front.openLinkTo(note.path, "viewer");
	const guest = await pages.guest();
	await openNote(guest, sharedAddress(note), note);
	const owner = await pages.owner();
	await openNote(owner, ownAddress(note), note);

	const renamed = await renameInTheApp(owner, note, "autumn");
	await typeAtLine(guest, " Still here.");
	await expect
		.poll(() => noteContent(request, renamed), { timeout: OPEN_MS })
		.toContain(`${LINE} Still here.`);

	await guest.goto(sharedAddress(note), { waitUntil: "load" });
	await expectSharedAs(guest, renamed, "Can edit");
	await openTheList(guest, testInfo);
	await expectListed(guest, renamed);
	await shot(guest, testInfo, "guest-finds-renamed-note");

	const ownerLater = await pages.owner();
	await openNote(ownerLater, ownAddress(renamed), renamed);
	await openShareDialog(ownerLater);
	await expect(ownerLater.getByTestId("share-person")).toHaveCount(1);
	const link = await ownerLater.getByTestId("share-link-url").inputValue();
	expect(decodeURIComponent(link)).toContain(`?note=${renamed.path}`);
	await shot(ownerLater, testInfo, "share-dialog-of-renamed-note");
	await closeShareDialog(ownerLater);
});

test("a new note under the old name opens for nobody who had the renamed one", async ({
	browser,
	request,
}, testInfo) => {
	const pages = pagesOf({ browser, testInfo });
	const note = await notes.create(request, testInfo, "budget");
	front.share(GRANTEE, note.path, "editor");
	const address = front.openLinkTo(note.path, "viewer");
	const guest = await pages.guest();
	await openNote(guest, sharedAddress(note), note);
	const path = note.path.replace(/\.md$/u, "-last-year.md");
	const renamed = await notes.rename(request, note, path);
	const newer = await notes.takePlaceOf(request, note);

	// Refused by the server itself, before the front knows about any of it.
	await expectClosed(guest, note);
	await guest.goto(sharedAddress(note), { waitUntil: "load" });
	await expectSharedAs(guest, renamed, "Can edit");
	await expectClosed(guest, note);
	const visitor = await pages.visitor();
	await openNote(visitor, address, renamed);
	await expectReadOnly(visitor);
	await expectClosed(visitor, note);

	const owner = await pages.owner();
	await openNote(owner, ownAddress(note), { ...note, title: "A newer note" });
	await openShareDialog(owner);
	await expect(owner.getByTestId("share-person")).toHaveCount(0);
	await expect(owner.getByTestId("share-link-url")).toHaveCount(0);
	expect(await noteContent(request, note)).toBe(newer);
});

test("the notes of a folder stay shared when the folder is renamed", async ({
	browser,
	request,
}, testInfo) => {
	const pages = pagesOf({ browser, testInfo });
	const folder = `${testInfo.project.name}-trips`;
	const note = await notes.create(request, testInfo, "lisbon", folder);
	front.share(GRANTEE, note.path, "editor");
	const address = front.openLinkTo(note.path, "editor");
	const guest = await pages.guest();
	await openNote(guest, sharedAddress(note), note);
	const visitor = await pages.visitor();
	await openNote(visitor, address, note);

	const moved = await notes.renameFolder(request, note, `${folder}-2026`);
	await typeAtLine(guest, " From the guest.");
	await expect
		.poll(() => noteContent(request, moved), { timeout: OPEN_MS })
		.toContain("From the guest.");
	await guest.reload({ waitUntil: "load" });
	await expectSharedAs(guest, moved, "Can edit");
	await openNote(visitor, address, moved);
	await expect(visitor.locator(".bn-editor")).toContainText("From the guest.");
});

test("a deleted note is shared with nobody, and with the same people after Undo", async ({
	browser,
	request,
}, testInfo) => {
	const pages = pagesOf({ browser, testInfo });
	const kept = await notes.create(request, testInfo, "kept");
	const note = await notes.create(request, testInfo, "deleted");
	front.share(GRANTEE, kept.path, "viewer");
	front.share(GRANTEE, note.path, "editor");
	const address = front.openLinkTo(note.path, "viewer");
	const guest = await pages.guest();
	await openNote(guest, sharedAddress(note), note);
	const owner = await pages.owner();
	await openNote(owner, ownAddress(note), note);

	await deleteOpenNote(owner);
	await expectNoteGone(guest, note);
	await openTheList(guest, testInfo);
	await expectListed(guest, kept);
	const visitor = await pages.visitor();
	expect((await visitor.goto(address))?.status()).toBe(404);
	await expect(visitor).toHaveTitle(LINK_OFF_TITLE);

	await pressUndo(owner, testInfo);
	await expectNoteOpen(owner, note);
	await openNote(guest, sharedAddress(note), note);
	await expectSharedAs(guest, note, "Can edit");
	await openNote(visitor, address, note);
	await expectSharedAs(visitor, note, "View only");
	await openShareDialog(owner);
	await expect(owner.getByTestId("share-person")).toHaveCount(1);
	await expect(owner.getByTestId("share-link-url")).toHaveCount(1);
});

test("a note restored from Recently deleted is shared again, a newer one in its place never", async ({
	browser,
	request,
}, testInfo) => {
	const pages = pagesOf({ browser, testInfo });
	const kept = await notes.create(request, testInfo, "kept");
	const note = await notes.create(request, testInfo, "restored");
	front.share(GRANTEE, kept.path, "viewer");
	front.share(GRANTEE, note.path, "editor");
	const guest = await pages.guest();
	await openNote(guest, sharedAddress(note), note);
	const owner = await pages.owner();
	await openNote(owner, ownAddress(note), note);

	await deleteOpenNote(owner);
	await expectNoteGone(guest, note);
	await openDeletedNotes(owner);
	await restoreFrom(deletedRow(owner, note.title));
	await expectNoteOpen(owner, note);
	await openNote(guest, sharedAddress(note), note);
	await expectSharedAs(guest, note, "Can edit");

	await deleteOpenNote(owner);
	await notes.takePlaceOf(request, note);
	await expectNoteGone(guest, note);
	await expectClosed(guest, note);
	await guest.goto(sharedAddress(note), { waitUntil: "load" });
	await expect(guest.locator(".bn-editor")).toHaveCount(0);
});
