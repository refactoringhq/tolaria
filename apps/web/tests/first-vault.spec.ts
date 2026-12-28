import {
	type Browser,
	expect,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	expectNoteOpen,
	OPEN_MS,
	ownAddress,
	sharedAddress,
	sharedRows,
} from "./sharedNote";
import { type FrontUser, GRANTEE, OWNER, ShareFront } from "./shareFront";
import { shot, type VaultNote, VaultNotes } from "./vaultNotes";

/**
 * TOL-641: people without a vault start with what was shared with them, or with a first vault. The
 * front leads them there from `/`, but a browser that has the app already opens `/` without asking
 * it, so the app does the same. A new vault opens on its first note, under an address that names
 * the note and nothing else: the path already says whose vault it is.
 */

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

interface Arrival {
	browser: Browser;
	testInfo: TestInfo;
	user: FrontUser;
}

/** A browser that has the app from an earlier visit to a shared note. */
async function returningGuest(
	arrival: Omit<Arrival, "user">,
	note: VaultNote,
): Promise<Page> {
	const page = await hostedPage({
		...arrival,
		front,
		user: GRANTEE,
		serviceWorkers: "allow",
	});
	await page.goto(sharedAddress(note), { waitUntil: "load" });
	await expectNoteOpen(page, note);
	await expect
		.poll(() => page.evaluate(async () => !!(await caches.match("/"))), {
			timeout: OPEN_MS,
		})
		.toBe(true);
	return page;
}

/** Opens the app's own address, which this browser answers itself. Only Chromium says so. */
async function openFromBrowser(page: Page): Promise<void> {
	const answer = await page.goto("/", { waitUntil: "commit" });
	const browserName = page.context().browser()?.browserType().name();
	if (browserName === "chromium")
		expect(answer?.fromServiceWorker()).toBe(true);
}

test("a guest who comes back through the app's address gets the notes shared with them", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "Kiln timetable");
	front.share(GRANTEE, note.path, "viewer");
	const page = await returningGuest({ browser, testInfo }, note);

	await openFromBrowser(page);

	await page.waitForURL(/\/vaults\/v_e2e\//u, { timeout: OPEN_MS });
	await expect(sharedRows(page)).toHaveCount(1, { timeout: OPEN_MS });
	await shot(page, testInfo, "guest-start");
});

test("whoever has neither a vault nor shared notes is led to a first vault", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "Glaze recipes");
	front.share(GRANTEE, note.path, "viewer");
	const page = await returningGuest({ browser, testInfo }, note);
	await front.reset();

	await openFromBrowser(page);

	await expect(page).toHaveURL(`${front.origin}/onboarding`, {
		timeout: OPEN_MS,
	});
	await expect(page).toHaveTitle("Where do you want your notes?");
});

test("a new vault opens on its first note, and the address names nothing else", async ({
	browser,
	request,
}, testInfo) => {
	const first = await notes.create(request, testInfo, "Get familiar");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });

	await page.goto(ownAddress(first), { waitUntil: "load" });
	await expectNoteOpen(page, first);
	const address = `${front.origin}/?note=${first.path}`;
	await expect(page).toHaveURL(address);

	await page.goto(`/?vault=demo-vault-v2&note=${first.path}`);
	await expectNoteOpen(page, first);
	await expect(page).toHaveURL(address);
});
