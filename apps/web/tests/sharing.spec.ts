import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	chooseOption,
	expectNoteRole,
	expectReadOnly,
	invite,
	OPEN_MS,
	openFromFrontPage,
	openFrontPage,
	openNote,
	openShareDialog,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import { GRANTEE, OWNER, ShareFront } from "./shareFront";
import { OWNER_NAME } from "./shareFrontAccounts";
import { expectSharedRole } from "./sidebar";
import { noteContent, shot, VaultNotes } from "./vaultNotes";

/**
 * TOL-237: the owner invites another beta user to a note or the whole vault from the note's
 * Share button, the invitee opens it from the front page, edits it as an editor or only reads
 * it as a viewer, and a revoke reaches a note that is already open. The front end is the
 * stand-in of shareFront.ts; the vault server, its access tickets and its websockets are the
 * real ones. Runs in every layout: desktop Chromium and WebKit, iPhone, iPad.
 *
 * The windows run without the offline service worker (offline.spec.ts covers it). In WebKit,
 * which the iPhone and iPad layouts also use, the worker installs about 2 s after the first
 * load and takes over the page; an "Open" from "Shared with me" at that moment sometimes never
 * reached the network, and every later load of the window stalled with it, until the test
 * timed out (web-gates, iphone-15 and ipad). The same family as TOL-230.
 */

test.describe.configure({ retries: 0, mode: "serial" });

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

test("an editor invited to a note by email edits it, and a revoke closes the open note", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "editor");
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	await openShareDialog(ownerPage);
	await invite(ownerPage, GRANTEE.email);
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await expect(ownerPage.getByTestId("share-person")).toContainText(
		`@${GRANTEE.github}`,
	);
	await shot(ownerPage, testInfo, "owner-share-dialog");
	await ownerPage.keyboard.press("Escape");

	const inviteePage = await hostedPage({ ...visit, user: GRANTEE });
	await openFromFrontPage(inviteePage, note);
	await expectNoteRole(inviteePage, "Can edit");

	const marker = ` edited by ana ${Date.now()}`;
	await typeAtLine(inviteePage, marker);
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(marker.trim());
	await shot(inviteePage, testInfo, "invitee-editing");

	await openShareDialog(ownerPage);
	await ownerPage.getByTestId("share-person-remove").click();
	await expect(ownerPage.getByTestId("share-people-empty")).toBeVisible();
	await expectRevoked(inviteePage, testInfo);
});

/** The open note stops and says why, and there is a way to whatever else is shared. */
async function expectRevoked(page: Page, testInfo: TestInfo): Promise<void> {
	const revoked = page.getByTestId("access-revoked-dialog");
	await expect(revoked).toBeVisible({ timeout: OPEN_MS });
	await expect(revoked).toHaveCSS("opacity", "1");
	await expect(revoked.getByTestId("access-revoked-home")).toHaveCount(0);
	await shot(page, testInfo, "invitee-revoked");
	// The page stopped: no new collaboration tickets are asked for once access is gone.
	const asked = front.ticketRequests.get(GRANTEE.userId) ?? 0;
	await page.waitForTimeout(3_000);
	expect(front.ticketRequests.get(GRANTEE.userId) ?? 0).toBe(asked);

	await revoked.getByTestId("access-revoked-shared-with-me").click();
	await expect(page.getByTestId("shared-start")).toContainText(
		"Nothing has been shared with you yet.",
		{ timeout: OPEN_MS },
	);
}

/** TOL-421: a viewer opens the note's history and previews a version, but cannot restore it. */
async function expectHistoryWithoutRestore(
	page: Page,
	testInfo: TestInfo,
): Promise<void> {
	await page.getByTestId("breadcrumb-overflow-menu-trigger").click();
	await page.getByTestId("note-history-menu-item").click();
	const history = page.getByTestId("note-history-drawer");
	await history.getByTestId("note-history-checkpoint").first().click();
	await expect(history.getByTestId("note-history-view-only")).toBeVisible({
		timeout: OPEN_MS,
	});
	await expect(history.getByTestId("note-history-restore")).toHaveCount(0);
	await shot(page, testInfo, "viewer-history");
}

test("a viewer invited to the vault by GitHub handle reads it but cannot change it", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "viewer");
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-scope", "Entire vault");
	await invite(ownerPage, "@nobody-e2e");
	await ownerPage.getByTestId("share-seat-confirm").click();
	await expect(ownerPage.getByTestId("share-error")).toHaveText(
		"No beta account with that email or GitHub username yet.",
	);
	await chooseOption(ownerPage, "share-role", "Can view");
	await invite(ownerPage, `@${GRANTEE.github}`);
	// TOL-431: the entire vault takes a paid seat, confirmed before anything is sent.
	await ownerPage.getByTestId("share-seat-confirm").click();
	await expect(ownerPage.getByTestId("share-person")).toContainText(
		"Entire vault",
	);
	await ownerPage.keyboard.press("Escape");

	const inviteePage = await hostedPage({ ...visit, user: GRANTEE });
	await openFrontPage(inviteePage);
	await expectSharedRole(inviteePage, `Shared by ${OWNER_NAME} · Can view`);
	await openNote(inviteePage, sharedAddress(note), note);
	await expect(inviteePage.getByTestId("shared-read-only-banner")).toBeVisible({
		timeout: OPEN_MS,
	});
	await expectReadOnly(inviteePage);
	await shot(inviteePage, testInfo, "viewer-read-only");

	const before = await noteContent(request, note);
	await typeAtLine(inviteePage, " not allowed");
	await inviteePage.waitForTimeout(1_500);
	expect(await noteContent(request, note)).toBe(before);
	await expectHistoryWithoutRestore(inviteePage, testInfo);
});
