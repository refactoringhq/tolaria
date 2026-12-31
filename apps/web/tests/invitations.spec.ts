import { expect, type Page, test } from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	chooseOption,
	expectNoteOpen,
	expectNoteRole,
	invite,
	OPEN_MS,
	openNote,
	openShareDialog,
	ownAddress,
	sharedAddress,
} from "./sharedNote";
import { GRANTEE, OWNER, ShareFront } from "./shareFront";
import { OWNER_NAME } from "./shareFrontAccounts";
import { expectSharedRole } from "./sidebar";
import { shot, VaultNotes } from "./vaultNotes";

/**
 * TOL-638: people are invited before they have an account. An invitation waits in the Share dialog,
 * where the owner changes it, sends it again or takes it back, and whoever accepts one arrives at
 * what they were invited to. The front end is the stand-in of shareFront.ts; the windows run
 * without the offline service worker, as in sharing.spec.ts.
 */

test.describe.configure({ retries: 0, mode: "serial" });

/** Nobody in the stand-in front end has this address. */
const NEWCOMER = "iris@example.com";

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

/** Waits until the menu has faded out: before that its button only closes it once more. */
async function expectMenuClosed(page: Page): Promise<void> {
	await expect(page.getByRole("menu")).toBeHidden();
}

async function chooseFromMenu(page: Page, item: string): Promise<void> {
	await page.getByTestId("share-invitation-menu").click();
	await page.getByRole("menuitem", { name: item, exact: true }).click();
	await expectMenuClosed(page);
}

/** What the page says once, and the address it leaves for a reload or a bookmark. */
async function expectWelcome(page: Page, text: string): Promise<void> {
	await expect(page.getByText(text)).toBeVisible({ timeout: OPEN_MS });
	expect(new URL(page.url()).searchParams.has("welcome")).toBe(false);
}

test("someone without an account waits in the list until the owner takes the invitation back", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "invited");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	await openShareDialog(page);
	const done = page.getByTestId("share-success");
	const invitation = page.getByTestId("share-invitation");

	await invite(page, NEWCOMER);
	await expect(done).toHaveText(`Invitation sent to ${NEWCOMER}.`);
	await expect(invitation).toContainText(NEWCOMER);
	await expect(invitation).toContainText("Invited today · Guest");
	await expect(page.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 1 of 5 guest places used.",
	);
	await shot(page, testInfo, "invitation-waiting");

	await chooseOption(page, "share-invitation-role", "Can view");
	await expect(page.getByTestId("share-invitation-role")).toHaveText(
		"Can view",
	);
	await chooseFromMenu(page, "Resend invitation");
	await expect(done).toHaveText(`Invitation sent again to ${NEWCOMER}.`);
	await page.getByTestId("share-invitation-menu").click();
	await expect(page.getByTestId("share-invitation-copy")).toBeVisible();
	await shot(page, testInfo, "invitation-menu");
	await page.keyboard.press("Escape");
	await expectMenuClosed(page);

	await chooseFromMenu(page, "Cancel invitation");
	await expect(done).toHaveText(
		`The invitation for ${NEWCOMER} no longer works.`,
	);
	await expect(page.getByTestId("share-people-empty")).toBeVisible();
	expect(front.inviteLinks()).toEqual([]);
});

test("whoever accepts an invitation arrives at what it was for and reads where to find it again", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "welcome");
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-scope", "Entire vault");
	await invite(ownerPage, GRANTEE.email);
	await ownerPage.getByTestId("share-seat-confirm").click();
	await expect(ownerPage.getByTestId("share-invitation")).toContainText(
		"Invited today · Member",
	);
	const [link = ""] = front.inviteLinks();

	const memberPage = await hostedPage({ ...visit, user: GRANTEE });
	await memberPage.goto(link, { waitUntil: "load" });
	await expectWelcome(
		memberPage,
		"You’re in. You can find this vault again under “Shared with me”.",
	);
	await shot(memberPage, testInfo, "member-first-visit");
	await expectSharedRole(memberPage, `Shared by ${OWNER_NAME} · Can edit`);

	await memberPage.close();
	await front.reset();
	front.share(GRANTEE, note.path, "editor");
	const guestPage = await hostedPage({ ...visit, user: GRANTEE });
	await guestPage.goto(`${sharedAddress(note)}&welcome=1`, {
		waitUntil: "load",
	});
	await expectNoteOpen(guestPage, note);
	await expectWelcome(
		guestPage,
		"You’re in. You can find this note again under “Shared with me”.",
	);
	await expectNoteRole(guestPage, "Can edit");
	await shot(guestPage, testInfo, "guest-first-visit");
});
