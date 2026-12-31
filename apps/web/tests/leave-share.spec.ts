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
	expectDialogFits,
	expectNoteOpen,
	expectNoteRole,
	OPEN_MS,
	openFrontPage,
	openNote,
	openShareDialog,
	openTheList,
	ownAddress,
	sharedAddress,
	sharedRows,
} from "./sharedNote";
import { GRANTEE, OWNER, ShareFront } from "./shareFront";
import { VAULT_NAME } from "./shareFrontAccounts";
import { openVaultMenu } from "./sidebar";
import { isPhone, isTouch, longPress } from "./touch";
import { shot, VaultNotes } from "./vaultNotes";

/**
 * TOL-675: whoever was given a note or a vault leaves it on their own: from the list of what is
 * shared with them, from the note's menu, or from the vault's. The front end is the stand-in of
 * shareFront.ts, which ends their connection as the hosted one does.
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

async function openRowMenu(
	page: Page,
	testInfo: TestInfo,
	row: Locator,
): Promise<Locator> {
	const menu = page.getByTestId("shared-note-context-menu");
	if (isTouch(testInfo)) await longPress(page, row, menu);
	else await row.click({ button: "right" });
	await expect(menu).toBeVisible();
	return menu;
}

/** The question names what is about to go, and what that means. */
async function expectQuestion(page: Page, name: string): Promise<Locator> {
	const question = page.getByTestId("leave-share-dialog");
	await expect(question).toContainText(`Leave “${name}”?`);
	await expect(question).toContainText("You’ll no longer be able to open it");
	return question;
}

/** Nobody but the person took it away, so nothing on the page may say so. */
async function expectNothingLeft(page: Page): Promise<void> {
	await expect(page.getByTestId("shared-start")).toContainText(
		"Nothing has been shared with you yet.",
		{ timeout: OPEN_MS },
	);
	await expect(page.getByTestId("access-revoked-dialog")).toHaveCount(0);
	expect(front.grantsOf(GRANTEE.userId)).toEqual([]);
}

test("a guest leaves one note from the list, and the open one from its menu", async ({
	browser,
	request,
}, testInfo) => {
	const open = await notes.create(request, testInfo, "open");
	const other = await notes.create(request, testInfo, "other");
	front.share(GRANTEE, open.path, "editor");
	front.share(GRANTEE, other.path, "viewer");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openNote(page, sharedAddress(open), open);
	await openTheList(page, testInfo);

	const row = sharedRows(page).filter({ hasText: other.title });
	const menu = await openRowMenu(page, testInfo, row);
	await shot(page, testInfo, "leave-from-list");
	await menu.getByRole("menuitem", { name: "Leave…" }).click();
	const question = await expectQuestion(page, other.title);
	await shot(page, testInfo, "leave-question");
	await question.getByRole("button", { name: "Leave" }).click();
	await expect(question).toBeHidden();
	await expect(sharedRows(page)).toHaveCount(1);
	await expect(sharedRows(page)).toContainText(open.title);

	if (isPhone(testInfo)) await sharedRows(page).click();
	await expectNoteOpen(page, open);
	await expectNoteRole(page, "Can edit");
	await page.getByRole("button", { name: "More note actions" }).click();
	await shot(page, testInfo, "leave-from-note");
	await page.getByRole("menuitem", { name: "Leave shared note…" }).click();
	await (await expectQuestion(page, open.title))
		.getByRole("button", { name: "Leave" })
		.click();
	await expectNothingLeft(page);

	const owner = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(owner, ownAddress(open), open);
	await openShareDialog(owner);
	await expect(owner.getByTestId("share-people-empty")).toBeVisible();
});

test("a member leaves somebody else's vault from its menu", async ({
	browser,
}, testInfo) => {
	front.share(GRANTEE, "*", "editor");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openFrontPage(page);
	const menu = await openVaultMenu(page);
	await expect(menu.getByTestId("vault-menu-leave")).toBeVisible();
	await shot(page, testInfo, "leave-from-vault-menu");
	await menu.getByTestId("vault-menu-leave").click();
	await (await expectQuestion(page, VAULT_NAME))
		.getByRole("button", { name: "Leave" })
		.click();
	await expectNothingLeft(page);
});

test("what can be done about a share stays in sight next to a long name", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "longname".repeat(12));
	front.share(GRANTEE, "*", "editor");
	front.share(GRANTEE, note.path, "viewer");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openFrontPage(page);
	await (await openVaultMenu(page))
		.getByTestId("vault-menu-shared-with-me")
		.click();
	await expect(page.getByTestId("shared-with-me-item")).toHaveCount(2);
	await expectDialogFits(page, "shared-with-me-dialog");
	await page
		.getByRole("button", { name: `More actions for ${note.title}` })
		.click();
	await page.getByRole("menuitem", { name: "Leave…" }).click();
	const question = page.getByTestId("leave-share-dialog");
	await expect(question).toContainText("Its vault is shared with you as well");
	await expectDialogFits(page, "leave-share-dialog");
	await question.getByRole("button", { name: "Leave" }).click();
	const rows = page.getByTestId("shared-with-me-item");
	await expect(rows).toHaveCount(1);
	await expect(rows).toContainText(VAULT_NAME);
});
