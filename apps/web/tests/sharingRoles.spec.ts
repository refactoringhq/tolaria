import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import {
	GRANTEE,
	GUEST_USERS,
	LINK_COOKIE,
	OWNER,
	ShareFront,
	USER_COOKIE,
} from "./shareFront";

/**
 * TOL-431: the member, guest and public-link model on top of TOL-237's Share dialog. Named
 * guests get one note to edit or view, the entire vault takes a paid seat the owner confirms
 * first, a sixth guest above five per seat is blocked, and anyone with a note's link edits it
 * as a "Link visitor" until the owner turns it down to view or off. The front end is the
 * stand-in of shareFront.ts; the vault server, its access tickets and websockets are real.
 * The windows run without the offline service worker, as in sharing.spec.ts.
 */

const AUTH = { authorization: `Bearer ${COLLAB_TOKEN}` };
const PLACEHOLDER_TOKEN = "via-share-front";
const OPEN_MS = 15_000;
/** Card TOL-431: a revoked or downgraded link stops further edits within 2 seconds. */
const REVOKE_MS = 2_000;
const LINE = "A line to share.";

test.describe.configure({ retries: 0, mode: "serial" });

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

const windows: BrowserContext[] = [];
const notes: SharedNote[] = [];

test.afterEach(async ({ request }) => {
	for (const context of windows.splice(0)) await context.close();
	for (const note of notes.splice(0)) await deleteNote(request, note);
	await front.reset();
});

interface SharedNote {
	path: string;
	title: string;
}

async function createNote(
	request: APIRequestContext,
	testInfo: TestInfo,
	name: string,
): Promise<SharedNote> {
	const slug = `${testInfo.project.name}-${name}-${Date.now()}`.replace(
		/[^a-z0-9-]/giu,
		"-",
	);
	const note = { path: `sharing/${slug}.md`, title: `Shared ${slug}` };
	const response = await request.put(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: { ...AUTH, "if-none-match": "*" },
		data: `---\ntype: Note\n---\n# ${note.title}\n\n${LINE}\n`,
	});
	expect(response.status()).toBe(201);
	notes.push(note);
	return note;
}

async function deleteNote(
	request: APIRequestContext,
	note: SharedNote,
): Promise<void> {
	const read = await request.get(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: AUTH,
	});
	expect(read.status(), `reading ${note.path} to delete it`).toBe(200);
	const deleted = await request.delete(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: { ...AUTH, "if-match": read.headers().etag ?? "" },
	});
	expect(deleted.status(), `deleting ${note.path}`).toBe(200);
}

async function noteContent(
	request: APIRequestContext,
	note: SharedNote,
): Promise<string> {
	const response = await request.get(`${REMOTE_URL}/v1/files/${note.path}`, {
		headers: AUTH,
	});
	expect(response.status()).toBe(200);
	return response.text();
}

/** Who the newest checkpoint of the note names: the co-author of the change, else the committer. */
async function latestAuthor(
	request: APIRequestContext,
	note: SharedNote,
): Promise<string> {
	const response = await request.get(`${REMOTE_URL}/v1/history/${note.path}`, {
		headers: AUTH,
	});
	const body = (await response.json()) as { checkpoints?: { author: string }[] };
	return body.checkpoints?.[0]?.author ?? "";
}

/** A window of an account (the owner with the token, anyone else through the front) or of nobody. */
async function windowOf(
	browser: Browser,
	testInfo: TestInfo,
	userId: string | null,
): Promise<BrowserContext> {
	const context = await browser.newContext({
		...testInfo.project.use,
		baseURL: front.origin,
		storageState: undefined,
		serviceWorkers: "block",
	});
	windows.push(context);
	const url = new URL(front.origin);
	if (userId)
		await context.addCookies([
			{ name: USER_COOKIE, value: userId, domain: url.hostname, path: "/" },
		]);
	const token = userId === OWNER.userId ? COLLAB_TOKEN : PLACEHOLDER_TOKEN;
	await context.addInitScript((credential) => {
		window.localStorage.setItem(
			"tolaria:claude-code-onboarding-dismissed",
			"1",
		);
		window.TOLARIA_REMOTE_URL = window.location.origin;
		window.TOLARIA_REMOTE_TOKEN = credential;
	}, token);
	return context;
}

function editorHeading(page: Page) {
	return page.locator(".bn-editor h1").first();
}

async function openNote(page: Page, href: string, note: SharedNote): Promise<void> {
	await page.goto(href, { waitUntil: "load" });
	await expect(editorHeading(page)).toContainText(note.title, {
		timeout: OPEN_MS,
	});
}

function ownHref(note: SharedNote): string {
	return `/?note=${encodeURIComponent(note.path)}`;
}

function sharedHref(note: SharedNote): string {
	return `/vaults/v_e2e/?note=${encodeURIComponent(note.path)}`;
}

async function openShareDialog(page: Page): Promise<void> {
	await page.getByTestId("share-note-button").click({ timeout: OPEN_MS });
	await expect(page.getByTestId("share-dialog")).toBeVisible();
}

async function chooseOption(
	page: Page,
	trigger: string,
	option: string,
): Promise<void> {
	await page.getByTestId(trigger).click();
	await page.getByRole("option", { name: option, exact: true }).click();
}

async function invite(page: Page, who: string): Promise<void> {
	await page.getByTestId("share-invitee").fill(who);
	await page.getByTestId("share-invite").click();
}

async function typeAtLine(page: Page, text: string): Promise<void> {
	await page.locator(".bn-editor .bn-inline-content", { hasText: LINE }).click();
	await page.keyboard.press("End");
	await page.keyboard.type(text);
}

async function shot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await testInfo.attach(name, {
		body: await page.screenshot(),
		contentType: "image/png",
	});
}

/** What the visitor's own credentials reach, through the front: the vault listing and another note. */
async function visitorReach(page: Page, other: SharedNote) {
	return page.evaluate(async (otherPath) => {
		const listing = await fetch("/vaults/v_e2e/v1/files", { cache: "no-store" });
		const paths = listing.ok
			? ((await listing.json()) as { files: { path: string }[] }).files.map((file) => file.path)
			: [];
		const otherNote = await fetch(`/vaults/v_e2e/v1/files/${otherPath}`, { cache: "no-store" });
		return { paths, otherStatus: otherNote.status };
	}, other.path);
}

test("named guests: an editor of one note edits it, a viewer of another only reads it", async ({
	browser,
	request,
}, testInfo) => {
	const edited = await createNote(request, testInfo, "guest-edit");
	const viewed = await createNote(request, testInfo, "guest-view");
	const viewer = GUEST_USERS[0];
	const ownerPage = await (await windowOf(browser, testInfo, OWNER.userId)).newPage();

	await openNote(ownerPage, ownHref(edited), edited);
	await openShareDialog(ownerPage);
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 0 of 5 guest places used.",
	);
	await invite(ownerPage, GRANTEE.email);
	await expect(ownerPage.getByTestId("share-person-kind")).toHaveText("Guest");
	await shot(ownerPage, testInfo, "owner-guest-editor");
	await ownerPage.keyboard.press("Escape");
	await openNote(ownerPage, ownHref(viewed), viewed);
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-role", "Can view");
	await invite(ownerPage, viewer.email);
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 2 of 5 guest places used.",
	);

	const editorPage = await (await windowOf(browser, testInfo, GRANTEE.userId)).newPage();
	await openNote(editorPage, sharedHref(edited), edited);
	const marker = ` guest edit ${Date.now()}`;
	await typeAtLine(editorPage, marker);
	await expect
		.poll(() => noteContent(request, edited), { timeout: OPEN_MS })
		.toContain(marker.trim());
	expect(await visitorReach(editorPage, viewed)).toEqual({
		paths: [edited.path],
		otherStatus: 404,
	});

	const viewerPage = await (await windowOf(browser, testInfo, viewer.userId)).newPage();
	await openNote(viewerPage, sharedHref(viewed), viewed);
	await expect(viewerPage.getByTestId("shared-read-only-banner")).toBeVisible({
		timeout: OPEN_MS,
	});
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
	note: SharedNote;
}

/** The owner turns the note's link on as "Can edit" and copies its URL. */
async function shareLinkToEdit(ownerPage: Page, testInfo: TestInfo): Promise<string> {
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-link-role", "Can edit");
	const linkUrl = await ownerPage.getByTestId("share-link-url").inputValue();
	expect(linkUrl).toMatch(/\/s\/[A-Za-z0-9_-]+$/u);
	await ownerPage.waitForTimeout(300);
	await shot(ownerPage, testInfo, "owner-link-can-edit");
	return linkUrl;
}

/** The visitor edits; git history names "Link visitor", and the owner sees them as one. */
async function expectAttributedEdit({ request, testInfo, ownerPage, visitorPage, note }: LinkScene): Promise<void> {
	await expect(visitorPage.getByTestId("status-shared-role")).toHaveText(
		"Link visitor · Can edit",
		{ timeout: OPEN_MS },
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
async function expectDowngradeToView({ request, testInfo, ownerPage, visitorPage, note }: LinkScene): Promise<void> {
	await openShareDialog(ownerPage);
	await chooseOption(ownerPage, "share-link-role", "Can view");
	await expect(visitorPage.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"false",
		{ timeout: REVOKE_MS },
	);
	await expect(visitorPage.getByTestId("status-shared-role")).toHaveText(
		"Link visitor · View only",
		{ timeout: OPEN_MS },
	);
	const viewOnly = await noteContent(request, note);
	await typeAtLine(visitorPage, " after the downgrade");
	await visitorPage.waitForTimeout(1_500);
	expect(await noteContent(request, note)).toBe(viewOnly);
	await shot(visitorPage, testInfo, "link-visitor-view-only");
}

/** "No access": the visitor is told access was removed, and the URL no longer opens anything. */
async function expectRevoked({ testInfo, ownerPage, visitorPage }: LinkScene, linkUrl: string): Promise<void> {
	const started = Date.now();
	await chooseOption(ownerPage, "share-link-role", "No access");
	await expect(ownerPage.getByTestId("share-link-status")).toHaveText(
		"Link turned off. Anyone using it lost access.",
	);
	await expect(visitorPage.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"false",
		{ timeout: REVOKE_MS },
	);
	const revoked = visitorPage.getByTestId("access-revoked-dialog");
	await expect(revoked).toBeVisible({ timeout: OPEN_MS });
	await expect(revoked).toContainText("The owner turned this link off.");
	await expect(revoked.getByTestId("access-revoked-home")).toHaveCount(0);
	testInfo.annotations.push({ type: "revoked-after-ms", description: String(Date.now() - started) });
	await shot(visitorPage, testInfo, "link-visitor-revoked");
	const reopened = await visitorPage.context().request.get(linkUrl, { maxRedirects: 0 });
	expect(reopened.status()).toBe(404);
}

test("anyone with the link edits as a link visitor, sees nothing else, and loses it at once", async ({
	browser,
	request,
}, testInfo) => {
	const note = await createNote(request, testInfo, "link");
	const other = await createNote(request, testInfo, "private");
	const ownerPage = await (await windowOf(browser, testInfo, OWNER.userId)).newPage();
	await openNote(ownerPage, ownHref(note), note);
	const linkUrl = await shareLinkToEdit(ownerPage, testInfo);

	const visitor = await windowOf(browser, testInfo, null);
	const visitorPage = await visitor.newPage();
	await openNote(visitorPage, new URL(linkUrl).pathname, note);
	expect((await visitor.cookies()).map((cookie) => cookie.name)).toContain(LINK_COOKIE);
	const scene = { request, testInfo, ownerPage, visitorPage, note };
	await expectAttributedEdit(scene);
	expect(await visitorReach(visitorPage, other)).toEqual({
		paths: [note.path],
		otherStatus: 404,
	});
	await expectDowngradeToView(scene);
	await expectRevoked(scene, linkUrl);
});

test("the entire vault takes a confirmed paid seat, and a sixth guest waits for one", async ({
	browser,
	request,
}, testInfo) => {
	const note = await createNote(request, testInfo, "seats");
	front.seedGuests(GUEST_USERS.slice(0, 5), note.path);
	const ownerPage = await (await windowOf(browser, testInfo, OWNER.userId)).newPage();
	await openNote(ownerPage, ownHref(note), note);
	await openShareDialog(ownerPage);

	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"All 5 guest places are used. Add a paid seat or remove a guest to invite someone new.",
	);
	await invite(ownerPage, GUEST_USERS[5].email);
	await expect(ownerPage.getByTestId("share-error")).toHaveText(
		"All guest places are used. Add a paid seat or remove a guest first.",
	);
	await shot(ownerPage, testInfo, "guest-cap-blocked");

	await chooseOption(ownerPage, "share-scope", "Entire vault");
	await invite(ownerPage, `@${GRANTEE.github}`);
	await expect(ownerPage.getByTestId("share-seat-confirmation")).toContainText(
		"That adds 1 paid seat: 1 → 2 seats.",
	);
	await shot(ownerPage, testInfo, "seat-confirmation");
	await ownerPage.getByTestId("share-seat-cancel").click();
	await expect(ownerPage.getByTestId("share-success")).toHaveText(
		"Nothing changed: no seat was added.",
	);
	expect(front.paidSeats()).toBe(1);
	expect(front.grantsOf(GRANTEE.userId)).toEqual([]);

	await ownerPage.getByTestId("share-invite").click();
	await ownerPage.getByTestId("share-seat-confirm").click();
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	expect(front.paidSeats()).toBe(2);

	await chooseOption(ownerPage, "share-scope", "This note");
	await expect(ownerPage.getByTestId("share-access-note")).toHaveText(
		"Guest · free. 5 of 10 guest places used.",
		{ timeout: OPEN_MS },
	);
	await invite(ownerPage, GUEST_USERS[5].email);
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await shot(ownerPage, testInfo, "sixth-guest-after-seat");
});
