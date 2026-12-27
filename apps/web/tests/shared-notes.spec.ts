import {
	expect,
	type Locator,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	expectNoteOpen,
	expectNoteRole,
	expectReadOnly,
	OPEN_MS,
	openFromFrontPage,
	openNote,
	sharedAddress,
	sharedRows,
	typeAtLine,
} from "./sharedNote";
import { GRANTEE, ShareFront } from "./shareFront";
import { LINK_OFF_TITLE } from "./shareFrontPages";
import { noteContent, shot, type VaultNote, VaultNotes } from "./vaultNotes";

/**
 * TOL-637: people who were given single notes see those notes and nothing else of the vault: one
 * list of what is shared with them, no sidebar, no sharing on. Whoever opens a public link reads or
 * types right away, with no account. The front end is the stand-in of shareFront.ts, which refuses
 * them the vault's list as the hosted one does. The windows run without the offline service worker,
 * as in sharing.spec.ts.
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

/** Nothing on the page leads into the vault or lets a guest share it on. */
async function expectNoWayFurther(page: Page): Promise<void> {
	await expect(page.locator(".app__sidebar")).toHaveCount(0);
	await expect(page.getByTestId("share-note-button")).toHaveCount(0);
	await expect(
		page.getByRole("button", { name: /AI/u }).filter({ visible: true }),
	).toHaveCount(0);
}

/** Where something that has to be on the page begins and ends, from the top. */
async function heightsOf(
	target: Locator,
): Promise<{ top: number; bottom: number }> {
	const box = await target.boundingBox();
	if (!box) throw new Error(`Not on the page: ${target}`);
	return { top: box.y, bottom: box.y + box.height };
}

/** The way to a vault of one's own follows the rows, and nothing floats above it. */
async function expectVaultHintInReach(page: Page): Promise<void> {
	const lastRow = await heightsOf(sharedRows(page).last());
	const hint = await heightsOf(page.getByTestId("own-vault-hint"));
	expect(hint.top).toBeGreaterThanOrEqual(lastRow.bottom);
	expect(hint.top).toBeLessThan(lastRow.bottom + 40);
	const account = await heightsOf(
		page.getByTestId("account-button").filter({ visible: true }),
	);
	const covered = account.top < hint.bottom && account.bottom > hint.top;
	expect(covered).toBe(false);
}

/** A phone shows the list as a step back from the note; elsewhere it stands beside it. */
async function readBesideTheList(
	page: Page,
	testInfo: TestInfo,
	second: VaultNote,
): Promise<void> {
	await sharedRows(page).filter({ hasText: second.title }).click();
	await expectNoteOpen(page, second);
	await expectNoteRole(page, "View only");
	await expectReadOnly(page);
	await expectVaultHintInReach(page);
	await shot(page, testInfo, "guest-list-beside-note");

	await page.getByRole("button", { name: "Close list" }).click();
	await expect(page.getByTestId("shared-notes-list")).toHaveCount(0);
	await shot(page, testInfo, "guest-note-alone");
	await page.getByTestId("open-shared-list").click();
	await expect(sharedRows(page)).toHaveCount(2);
}

async function readFromThePhonesList(
	page: Page,
	testInfo: TestInfo,
	second: VaultNote,
): Promise<void> {
	await shot(page, testInfo, "guest-note-on-phone");
	await page.getByTestId("phone-back-to-notes").click();
	await expect(sharedRows(page)).toHaveCount(2);
	await expect(sharedRows(page).first()).toBeVisible();
	await expectVaultHintInReach(page);
	await shot(page, testInfo, "guest-list-on-phone");
	await sharedRows(page).filter({ hasText: second.title }).click();
	await expectNoteOpen(page, second);
	await expectNoteRole(page, "View only");
}

test("a guest finds everything shared with them in one list, and nothing else", async ({
	browser,
	request,
}, testInfo) => {
	const first = await notes.create(request, testInfo, "first");
	const second = await notes.create(request, testInfo, "second");
	front.share(GRANTEE, first.path, "editor");
	front.share(GRANTEE, second.path, "viewer");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openFromFrontPage(page, first);
	await expectNoteRole(page, "Can edit");
	await expectNoWayFurther(page);
	const phone = testInfo.project.name.startsWith("iphone");
	const read = phone ? readFromThePhonesList : readBesideTheList;
	await read(page, testInfo, second);
	await expectNoWayFurther(page);
});

/** The way from a note that is gone back to what is still shared. */
async function openTheList(page: Page, testInfo: TestInfo): Promise<void> {
	const phone = testInfo.project.name.startsWith("iphone");
	await page
		.getByTestId(phone ? "phone-back-to-notes" : "open-shared-list")
		.click();
	await expect(sharedRows(page).first()).toBeVisible({ timeout: OPEN_MS });
}

async function expectNoteGone(page: Page, note: VaultNote): Promise<void> {
	const gone = page.getByTestId("shared-note-gone");
	await expect(gone).toContainText("This note isn’t here anymore", {
		timeout: OPEN_MS,
	});
	await expect(page.locator(".bn-editor")).toHaveCount(0);
	expect(decodeURIComponent(page.url())).toContain(note.path);
}

test("a note that is taken back while it is open closes, and the others stay", async ({
	browser,
	request,
}, testInfo) => {
	const kept = await notes.create(request, testInfo, "kept");
	const taken = await notes.create(request, testInfo, "taken");
	front.share(GRANTEE, kept.path, "editor");
	front.share(GRANTEE, taken.path, "editor");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openNote(page, sharedAddress(taken), taken);
	await expectNoteRole(page, "Can edit");

	await front.takeBack(GRANTEE, taken.path);
	await expectNoteGone(page, taken);
	await shot(page, testInfo, "guest-note-taken-back");
	await openTheList(page, testInfo);
	await expect(sharedRows(page)).toHaveCount(1);
	await sharedRows(page).filter({ hasText: kept.title }).click();
	await expectNoteOpen(page, kept);
	await expectNoteRole(page, "Can edit");
});

test("a note that was taken back meanwhile is said to be gone when it is opened", async ({
	browser,
	request,
}, testInfo) => {
	const kept = await notes.create(request, testInfo, "kept");
	const taken = await notes.create(request, testInfo, "taken");
	front.share(GRANTEE, kept.path, "editor");
	front.share(GRANTEE, taken.path, "editor");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openNote(page, sharedAddress(kept), kept);
	await openTheList(page, testInfo);
	await expect(sharedRows(page)).toHaveCount(2);

	await front.takeBack(GRANTEE, taken.path);
	await sharedRows(page).filter({ hasText: taken.title }).click();
	await expectNoteGone(page, taken);
	await shot(page, testInfo, "guest-note-gone-from-list");
});

test("a visitor with a link to view reads the note, with ways to log in and to try Tolaria", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "public");
	const address = front.openLinkTo(note.path, "viewer");
	const page = await hostedPage({ browser, testInfo, front, user: null });
	await openNote(page, address, note);
	await expectNoteRole(page, "View only");
	await expectReadOnly(page);
	await expectNoWayFurther(page);
	await expect(page.getByTestId("link-visitor-pill")).toHaveCount(0);
	const before = await noteContent(request, note);
	await typeAtLine(page, " not allowed");
	await page.waitForTimeout(1_500);
	expect(await noteContent(request, note)).toBe(before);
	await shot(page, testInfo, "visitor-reading");

	await page.getByRole("button", { name: "Try Tolaria" }).click();
	await expect(page).toHaveTitle("Create your account");
	await openNote(page, address, note);
	await page.getByRole("button", { name: "Log in" }).click();
	await expect(page).toHaveTitle("Log in to Tolaria");
});

test("a link that is off and one that never existed show the same page", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "off");
	const address = front.openLinkTo(note.path, "editor");
	await front.closeLinkTo(note.path);
	const page = await hostedPage({ browser, testInfo, front, user: null });
	for (const link of [address, "/links/never.existed/"]) {
		const answer = await page.goto(link);
		expect(answer?.status()).toBe(404);
		await expect(page).toHaveTitle(LINK_OFF_TITLE);
	}
});

test("someone with nothing shared and no vault is shown the way to one", async ({
	browser,
}, testInfo) => {
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await page.goto("/shared", { waitUntil: "load" });
	const start = page.getByTestId("shared-start");
	await expect(start).toContainText("Nothing has been shared with you yet.", {
		timeout: OPEN_MS,
	});
	await shot(page, testInfo, "nothing-shared");
	await start.getByRole("button", { name: "Create your own vault" }).click();
	await expect(page).toHaveTitle("Where do you want your notes?");
});
