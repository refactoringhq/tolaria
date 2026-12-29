import {
	type APIRequestContext,
	expect,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	chooseOption,
	closeShareDialog,
	expectNoteRole,
	expectReadOnly,
	expectShareDialogFits,
	invite,
	OPEN_MS,
	openNote,
	openShareDialog,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import { GRANTEE, GUEST_USERS, OWNER, ShareFront } from "./shareFront";
import { OWNER_NAME } from "./shareFrontAccounts";
import { LINK_OFF_TITLE } from "./shareFrontPages";
import { expectSharedRole, openVaultMenu } from "./sidebar";
import {
	latestAuthor,
	noteContent,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";

/**
 * TOL-431: the member, guest and public-link model on top of TOL-237's Share dialog. Named
 * guests get one note to edit or view, the entire vault takes a paid seat the owner confirms
 * first, a sixth guest above five per seat is blocked, and anyone with a note's link edits it
 * as a "Link visitor" until the owner turns it down to view or off. The front end is the
 * stand-in of shareFront.ts; the vault server, its access tickets and websockets are real.
 * The windows run without the offline service worker, as in sharing.spec.ts.
 */

/** Card TOL-431: a revoked or downgraded link stops further edits within 2 seconds. */
const REVOKE_MS = 2_000;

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

/** How the page's own rights are answered for the vault's list and for another note. */
async function answersElsewhere(page: Page, base: string, other: VaultNote) {
	return page.evaluate(
		async ([root, path]) => {
			const statusOf = async (route: string) =>
				(await fetch(`${root}/v1/${route}`, { cache: "no-store" })).status;
			return {
				list: await statusOf("files"),
				other: await statusOf(`files/${path}`),
			};
		},
		[base, other.path],
	);
}

const REFUSED_ELSEWHERE = { list: 403, other: 403 };

test("named guests: an editor of one note edits it, a viewer of another only reads it", async ({
	browser,
	request,
}, testInfo) => {
	const edited = await notes.create(request, testInfo, "guest-edit");
	const viewed = await notes.create(request, testInfo, "guest-view");
	const [viewer] = GUEST_USERS;
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });

	await openNote(ownerPage, ownAddress(edited), edited);
	await openShareDialog(ownerPage);
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 0 of 5 guest places used.",
	);
	await invite(ownerPage, GRANTEE.email);
	await expect(ownerPage.getByTestId("share-person-kind")).toHaveText("Guest");
	await shot(ownerPage, testInfo, "owner-guest-editor");
	await ownerPage.keyboard.press("Escape");
	await openNote(ownerPage, ownAddress(viewed), viewed);
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-role", "Can view");
	await invite(ownerPage, viewer.email);
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 2 of 5 guest places used.",
	);

	const editorPage = await hostedPage({ ...visit, user: GRANTEE });
	await openNote(editorPage, sharedAddress(edited), edited);
	await expectNoteRole(editorPage, "Can edit");
	const marker = ` guest edit ${Date.now()}`;
	await typeAtLine(editorPage, marker);
	await expect
		.poll(() => noteContent(request, edited), { timeout: OPEN_MS })
		.toContain(marker.trim());
	expect(await answersElsewhere(editorPage, "/vaults/v_e2e", viewed)).toEqual(
		REFUSED_ELSEWHERE,
	);

	const viewerPage = await hostedPage({ ...visit, user: viewer });
	await openNote(viewerPage, sharedAddress(viewed), viewed);
	await expectNoteRole(viewerPage, "View only");
	await expectReadOnly(viewerPage);
	const before = await noteContent(request, viewed);
	await typeAtLine(viewerPage, " not allowed");
	await viewerPage.waitForTimeout(1_500);
	expect(await noteContent(request, viewed)).toBe(before);
	await shot(viewerPage, testInfo, "guest-viewer-read-only");
});

interface LinkScene {
	request: APIRequestContext;
	testInfo: TestInfo;
	ownerPage: Page;
	visitorPage: Page;
	note: VaultNote;
}

/** The owner turns the note's link on as "Can edit" and copies its URL. */
async function shareLinkToEdit(
	ownerPage: Page,
	testInfo: TestInfo,
): Promise<string> {
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-link-role", "Can edit");
	const linkUrl = await ownerPage.getByTestId("share-link-url").inputValue();
	expect(linkUrl).toMatch(/\/links\/[\w-]{22}\.[\w-]{43}\/\?note=/u);
	await ownerPage.waitForTimeout(300);
	await shot(ownerPage, testInfo, "owner-link-can-edit");
	return linkUrl;
}

/** The visitor edits; git history names "Link visitor", and the owner sees them as one. */
async function expectAttributedEdit({
	request,
	testInfo,
	ownerPage,
	visitorPage,
	note,
}: LinkScene): Promise<void> {
	await expectNoteRole(visitorPage, "Can edit");
	await expect(visitorPage.getByTestId("link-visitor-pill")).toContainText(
		"Others see you as “Link visitor”",
	);
	const marker = ` link edit ${Date.now()}`;
	await typeAtLine(visitorPage, marker);
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(marker.trim());
	await expect
		.poll(() => latestAuthor(request, note), { timeout: OPEN_MS })
		.toBe("Link visitor");
	await shot(visitorPage, testInfo, "link-visitor-editing");
	await ownerPage.keyboard.press("Escape");
	const visitorAvatar = ownerPage.getByTestId("note-presence-avatar").first();
	await expect(visitorAvatar).toHaveAccessibleName(/^Link visitor · /u, {
		timeout: OPEN_MS,
	});
	await expect(visitorAvatar).toHaveText("LV");
	await shot(ownerPage, testInfo, "owner-sees-link-visitor");
}

/** "Can view": the open note turns read only within 2 seconds and takes no more edits. */
async function expectDowngradeToView({
	request,
	testInfo,
	ownerPage,
	visitorPage,
	note,
}: LinkScene): Promise<void> {
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-link-role", "Can view");
	await expectReadOnly(visitorPage, REVOKE_MS);
	await expectNoteRole(visitorPage, "View only");
	await expect(visitorPage.getByTestId("link-visitor-pill")).toHaveCount(0);
	const viewOnly = await noteContent(request, note);
	await typeAtLine(visitorPage, " after the downgrade");
	await visitorPage.waitForTimeout(1_500);
	expect(await noteContent(request, note)).toBe(viewOnly);
	await shot(visitorPage, testInfo, "link-visitor-view-only");
}

/** "No access": the note closes at once, and its address says that it leads nowhere now. */
async function expectTurnedOff(
	{ testInfo, ownerPage, visitorPage }: LinkScene,
	linkUrl: string,
): Promise<void> {
	const started = Date.now();
	await chooseOption(ownerPage, "share-link-role", "No access");
	await expect(ownerPage.getByTestId("share-link-status")).toHaveText(
		"Link turned off. Anyone using it lost access.",
	);
	const editable = visitorPage.locator('.bn-editor[contenteditable="true"]');
	await expect(editable).toHaveCount(0, { timeout: REVOKE_MS });
	await expect(visitorPage).toHaveTitle(LINK_OFF_TITLE, { timeout: OPEN_MS });
	testInfo.annotations.push({
		type: "revoked-after-ms",
		description: String(Date.now() - started),
	});
	await shot(visitorPage, testInfo, "link-visitor-turned-off");
	const reopened = await visitorPage
		.context()
		.request.get(linkUrl, { maxRedirects: 0 });
	expect(reopened.status()).toBe(404);
}

test("anyone with the link edits as a link visitor, sees nothing else, and loses it at once", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "link");
	const other = await notes.create(request, testInfo, "private");
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	const linkUrl = await shareLinkToEdit(ownerPage, testInfo);

	const visitorPage = await hostedPage({ ...visit, user: null });
	await openNote(visitorPage, linkUrl, note);
	await expect(visitorPage.getByTestId("shared-by")).toHaveText(
		`Shared by ${OWNER_NAME}`,
	);
	const scene = { request, testInfo, ownerPage, visitorPage, note };
	await expectAttributedEdit(scene);
	const base = new URL(linkUrl).pathname.replace(/\/$/u, "");
	expect(await answersElsewhere(visitorPage, base, other)).toEqual(
		REFUSED_ELSEWHERE,
	);
	await expectDowngradeToView(scene);
	await expectTurnedOff(scene, linkUrl);
});

/** The vault's own Share dialog, with the public links of all its notes (TOL-674). */
async function openVaultsShareDialog(page: Page): Promise<void> {
	await page.goto("/", { waitUntil: "load" });
	const menu = await openVaultMenu(page);
	await menu.getByTestId("vault-menu-share-vault").click();
	await expect(page.getByTestId("public-links")).toBeVisible();
}

test("the vault's share dialog lists every public link, and changes or ends one", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "listed");
	const other = await notes.create(request, testInfo, "other");
	front.openLinkTo(other.path, "viewer");
	const visit = { browser, testInfo, front };
	const ownerPage = await hostedPage({ ...visit, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	const linkUrl = await shareLinkToEdit(ownerPage, testInfo);
	const visitorPage = await hostedPage({ ...visit, user: null });
	await openNote(visitorPage, linkUrl, note);
	await expectNoteRole(visitorPage, "Can edit");

	await openVaultsShareDialog(ownerPage);
	const links = ownerPage.getByTestId("public-link");
	await expect(links).toHaveCount(2);
	await expectShareDialogFits(ownerPage);
	await shot(ownerPage, testInfo, "vault-public-links");
	const link = links.filter({ hasText: note.title });
	await link.getByTestId("public-link-role").click();
	await ownerPage.getByRole("option", { name: "Can view" }).click();
	await expectReadOnly(visitorPage, REVOKE_MS);
	await expectNoteRole(visitorPage, "View only");

	await link.getByTestId("public-link-menu").click();
	await ownerPage.getByTestId("public-link-turn-off").click();
	await expect(ownerPage.getByTestId("share-link-status")).toHaveText(
		"Link turned off. Anyone using it lost access.",
	);
	await expect(links).toHaveCount(1);
	await expect(links).not.toContainText(note.title);
	await expect(visitorPage).toHaveTitle(LINK_OFF_TITLE, { timeout: OPEN_MS });
});

test("the entire vault takes a confirmed paid seat, and a sixth guest waits for one", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "seats");
	front.seedGuests(GUEST_USERS.slice(0, 5), note.path);
	const ownerPage = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(ownerPage, ownAddress(note), note);
	await openShareDialog(ownerPage);

	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"All 5 guest places are used. Add a paid seat or remove a guest to invite someone new.",
	);
	await invite(ownerPage, GUEST_USERS[5].email);
	await expect(ownerPage.getByTestId("share-error")).toHaveText(
		"There’s no free guest place. Add a paid seat or remove a guest first.",
	);
	await shot(ownerPage, testInfo, "guest-cap-blocked");

	await chooseOption(ownerPage, "share-scope", "Entire vault");
	await invite(ownerPage, `@${GRANTEE.github}`);
	await expect(ownerPage.getByTestId("share-seat-confirmation")).toContainText(
		"that adds 1 paid seat: 1 → 2 seats, $192 a year instead of $96.",
	);
	await expectShareDialogFits(ownerPage);
	await shot(ownerPage, testInfo, "seat-confirmation");
	await ownerPage.getByTestId("share-seat-cancel").click();
	await expect(ownerPage.getByTestId("share-success")).toHaveText(
		"Nothing changed: no seat was added.",
	);
	expect(front.paidSeats()).toBe(1);
	expect(front.grantsOf(GRANTEE.userId)).toEqual([]);

	await ownerPage.getByTestId("share-invite").click();
	await ownerPage.getByTestId("share-seat-confirm").click();
	await expect(ownerPage.getByTestId("share-invitation")).toBeVisible();
	// TOL-638: the seat is paid once they accept, not for someone who may never come.
	expect(front.paidSeats()).toBe(1);
	const [inviteLink = ""] = front.inviteLinks();
	const memberPage = await hostedPage({
		browser,
		testInfo,
		front,
		user: GRANTEE,
	});
	await memberPage.goto(inviteLink, { waitUntil: "load" });
	await expectSharedRole(memberPage, `Shared by ${OWNER_NAME} · Can edit`);
	expect(front.paidSeats()).toBe(2);

	await closeShareDialog(ownerPage);
	await openShareDialog(ownerPage);
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 5 of 10 guest places used.",
		{ timeout: OPEN_MS },
	);
	await invite(ownerPage, GUEST_USERS[5].email);
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await shot(ownerPage, testInfo, "sixth-guest-after-seat");
});
