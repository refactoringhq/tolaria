import {
	type APIRequestContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import { queuedEdits } from "./offlineSession";
import {
	expectNoteOpen,
	OPEN_MS,
	openNote,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import { type FrontUser, GRANTEE, OWNER, ShareFront } from "./shareFront";
import { syncStatus } from "./syncStatus";
import {
	LINE,
	noteContent,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";

/**
 * TOL-639: when the session ends while somebody writes, the page says so and keeps what they
 * write on the device. Logging in again in another tab sends it, without touching the first one.
 * Nobody else's session ever does. The front end is the stand-in of shareFront.ts.
 */

const BEFORE = " Before.";
const AFTER = " After.";
const WRITTEN = `${LINE}${BEFORE}${AFTER}`;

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

interface OpenNote {
	page: Page;
	note: VaultNote;
	user: FrontUser;
	request: APIRequestContext;
}

function sessionDialog(page: Page) {
	return page.getByTestId("session-dialog");
}

function notice(page: Page) {
	return page.getByTestId("web-notice");
}

async function expectOnServer(
	{ request, note }: Pick<OpenNote, "request" | "note">,
	text: string,
): Promise<void> {
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(text);
}

/** Someone's session runs out while they write. The page only notices once it has to connect again. */
async function endSession(work: OpenNote): Promise<void> {
	const { page, user } = work;
	await typeAtLine(page, BEFORE);
	await expectOnServer(work, `${LINE}${BEFORE}`);
	front.endSession(user);
	front.dropLiveConnections();
	await expect(sessionDialog(page)).toBeVisible({ timeout: OPEN_MS });
	await expect(sessionDialog(page)).toContainText("You’ve been logged out");
	await expect(sessionDialog(page)).toContainText(
		"Your changes are saved on this device and are sent as soon as you log in again.",
	);
}

/** Goes on where they were: the dialog gives the cursor back, so nobody clicks into the note again. */
async function writeOn({ page }: OpenNote): Promise<void> {
	await page.getByRole("button", { name: "Not now" }).click();
	await expect(sessionDialog(page)).toBeHidden();
	await expect(page.locator(".bn-editor")).toBeFocused();
	await page.keyboard.type(AFTER);
	await expect(page.locator(".bn-editor")).toContainText(WRITTEN);
	await expect
		.poll(async () => (await queuedEdits(page)).map(({ content }) => content))
		.toEqual([expect.stringContaining(WRITTEN)]);
	await expect(syncStatus(page)).toHaveAttribute("data-sync", "unsent");
	await expect(notice(page)).toContainText(
		"You’re logged out. Changes are saved on this device until you log in.",
	);
}

/** Logs in through the notice, which opens a tab of its own, and closes that tab again. */
async function logInInAnotherTab(page: Page, user: FrontUser): Promise<void> {
	const opened = page.context().waitForEvent("page");
	await notice(page).getByRole("link", { name: "Log in again" }).click();
	const tab = await opened;
	await tab.getByRole("link", { name: user.email }).click();
	await expect(tab.getByRole("heading")).toHaveText("You’re logged in");
	await tab.close();
}

for (const { who, user, address } of [
	{ who: "the owner", user: OWNER, address: ownAddress },
	{ who: "a member", user: GRANTEE, address: sharedAddress },
]) {
	test(`${who} writes on after the session has ended, and logging in again sends it`, async ({
		browser,
		request,
	}, testInfo) => {
		const note = await notes.create(request, testInfo, "session");
		if (user !== OWNER) front.share(user, note.path, "editor");
		const page = await hostedPage({ browser, testInfo, front, user });
		await openNote(page, address(note), note);
		const work = { page, note, user, request };

		await endSession(work);
		await shot(page, testInfo, "session-ended");
		await writeOn(work);
		await shot(page, testInfo, "writing-on");
		expect(await noteContent(request, note)).not.toContain(AFTER);

		await logInInAnotherTab(page, user);
		await expect(page.getByText("You’re back. 1 change synced.")).toBeVisible({
			timeout: OPEN_MS,
		});
		await shot(page, testInfo, "back");
		await expectOnServer(work, WRITTEN);
		await expect(notice(page)).toHaveCount(0);
		await expect.poll(() => queuedEdits(page)).toEqual([]);
		await page.keyboard.type(" Later.");
		await expectOnServer(work, `${WRITTEN} Later.`);
	});
}

test("a reload after the session has ended leads to the log-in page and back, with everything written", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "session-reload");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	const work = { page, note, user: OWNER, request };
	await endSession(work);
	await writeOn(work);

	await page.reload();
	await page.waitForURL(/\/login\?next=/u, { timeout: OPEN_MS });
	expect(await noteContent(request, note)).not.toContain(AFTER);
	await page.getByRole("link", { name: OWNER.email }).click();
	await expectNoteOpen(page, note);
	await expect(page.locator(".bn-editor")).toContainText(WRITTEN);
	await expectOnServer(work, WRITTEN);
});

test("somebody else's session never sends what the first person wrote", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "session-other");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	const work = { page, note, user: OWNER, request };
	await endSession(work);
	await writeOn(work);

	// The page isn't the owner's anymore, so it is left for what the other person has.
	await logInInAnotherTab(page, GRANTEE);
	await page.waitForURL(/\/onboarding$/u, { timeout: OPEN_MS });
	expect(await noteContent(request, note)).not.toContain(AFTER);
	expect(await queuedEdits(page)).toHaveLength(1);

	await page.goto(`/login?${new URLSearchParams({ next: ownAddress(note) })}`);
	await page.getByRole("link", { name: OWNER.email }).click();
	await expectNoteOpen(page, note);
	await expectOnServer(work, WRITTEN);
});
