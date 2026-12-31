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
	configurePage,
	isCached,
	noteList,
	queuedEdits,
	setDeviceOnline,
	uncachedAssets,
} from "./offlineSession";
import { expectNoteOpen, OPEN_MS, ownAddress, typeAtLine } from "./sharedNote";
import { type FrontUser, GRANTEE, OWNER, ShareFront } from "./shareFront";
import { LINE, noteContent, type VaultNote, VaultNotes } from "./vaultNotes";

/**
 * TOL-646: what the app keeps in a browser belongs to one account. It opens from there without a
 * connection, nobody else who logs in in the same browser ever sees it, and logging out takes it
 * away, from another browser, too (TOL-677). Since TOL-676 so does deleting the vault: nothing of
 * it gets into the next one. The front end is the stand-in of shareFront.ts, here with the offline
 * service worker.
 */

const UNSENT = " Only here.";
/** The vault that takes the place of a deleted one. */
const NEXT_VAULT = "v_next";
/** What the app remembers of whoever is logged in, with or without a vault. */
const ACCOUNT_NAMES = "tolaria:hosted-account";
/** Stands for all that the app remembers without saying which vault it was in. */
const OLD_SETTING = "tolaria:of-the-deleted-vault";
/** What stays in a browser nobody is logged in to: how the app looks on this device. */
const OF_THE_DEVICE = [
	"tolaria:device-owner",
	// Dismissed by the specs' page itself before every start, see hostedPage.ts.
	"tolaria:claude-code-onboarding-dismissed",
	"tolaria-theme",
	"tolaria:zoom-level",
	"tolaria-view-mode",
	"tolaria:layout-panels",
	"tolaria:right-panel-collapsed",
	"tolaria:legacy-storage-migrated",
	"tolaria:config-migrated-to-vault",
];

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

function rowOf(page: Page, { title }: VaultNote) {
	return noteList(page).getByText(title, { exact: true });
}

function logInLink(page: Page, { email }: FrontUser) {
	return page.getByRole("link", { name: email });
}

/** The owner's visit to a note, until all that the next start needs without the server is there. */
async function visit(page: Page, note: VaultNote): Promise<void> {
	await page.goto("/", { waitUntil: "networkidle" });
	await expect(rowOf(page, note)).toBeVisible({ timeout: OPEN_MS });
	await expect
		.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), {
			timeout: OPEN_MS,
		})
		.toBe(true);
	await rowOf(page, note).click();
	await expectNoteOpen(page, note);
	await expect
		.poll(() => isCached(page, note.path), { timeout: OPEN_MS })
		.toBe(true);
	await expect
		.poll(() => uncachedAssets(page), { timeout: OPEN_MS })
		.toEqual([]);
}

interface Visit {
	browser: Parameters<typeof hostedPage>[0]["browser"];
	request: APIRequestContext;
	testInfo: TestInfo;
}

async function visitOnce(
	{ browser, request, testInfo }: Visit,
	name: string,
): Promise<{ page: Page; note: VaultNote }> {
	const note = await notes.create(request, testInfo, name);
	const page = await hostedPage({
		browser,
		testInfo,
		front,
		user: OWNER,
		serviceWorkers: "allow",
	});
	await configurePage(page, true);
	await visit(page, note);
	return { page, note };
}

/** A change that only this browser has. Afterwards the app is closed and the front within reach again. */
async function writeWithoutConnection(page: Page): Promise<void> {
	front.disconnect();
	await setDeviceOnline(page, false);
	await typeAtLine(page, UNSENT);
	await expect
		.poll(async () => (await queuedEdits(page)).map(({ content }) => content), {
			timeout: OPEN_MS,
		})
		.toEqual([expect.stringContaining(`${LINE}${UNSENT}`)]);
	// An app that stays open would send it by itself.
	await page.goto("about:blank");
	front.reconnect();
}

/** Whatever of somebody's notes and changes the browser still holds, wherever it is. */
function keptNotes(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const answerTo = <T>(request: IDBRequest<T>) =>
			new Promise<T>((resolve, reject) => {
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
		const kept = (await caches.keys()).filter((name) =>
			name.startsWith("tolaria-web-account-"),
		);
		// Only databases that are there: opening another one would create it.
		for (const { name } of await indexedDB.databases()) {
			if (!name?.startsWith("tolaria-")) continue;
			const db = await answerTo(indexedDB.open(name));
			for (const store of Array.from(db.objectStoreNames)) {
				const keys = await answerTo(
					db.transaction(store).objectStore(store).getAllKeys(),
				);
				kept.push(...keys.map((key) => `${name}: ${String(key)}`));
			}
			db.close();
		}
		return kept;
	});
}

/** What of the app's settings is a person's, and not about how it looks on this device. */
async function personalSettings(page: Page): Promise<string[]> {
	const settings = await page.evaluate(() => Object.keys(window.localStorage));
	return settings.filter((key) => !OF_THE_DEVICE.includes(key));
}

/** Which vault the browser says it keeps things of as the owner's. */
function notedVault(page: Page): Promise<unknown> {
	return page.evaluate(
		(key) =>
			new Promise((resolve) => {
				const open = indexedDB.open("tolaria-entries");
				open.onsuccess = () => {
					const db = open.result;
					const record = db
						.transaction("entries")
						.objectStore("entries")
						.get(key);
					record.onsuccess = () => {
						db.close();
						resolve(record.result);
					};
				};
			}),
		`account:${OWNER.userId}\u0001vault`,
	);
}

/** Counts how often the app starts on this page from now on. */
function countLoads(page: Page): () => number {
	let loads = 0;
	page.on("domcontentloaded", () => {
		// WebKit says only now that the empty page was there, after the app was closed with it.
		if (page.url() !== "about:blank") loads += 1;
	});
	return () => loads;
}

/** What the person writes in their next vault gets there, and nothing of the deleted one does. */
async function expectNextVaultWorks(
	page: Page,
	request: APIRequestContext,
	note: VaultNote,
): Promise<void> {
	const text = " In the next vault.";
	await rowOf(page, note).click();
	await expectNoteOpen(page, note);
	await typeAtLine(page, text);
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(`${LINE}${text}`);
	expect(await queuedEdits(page)).toEqual([]);
	expect(await personalSettings(page)).not.toContain(OLD_SETTING);
}

/**
 * Remembers from the next page on whether a text was ever on screen in this tab, however briefly.
 * Answers how to ask for that.
 */
async function watchFor(
	page: Page,
	text: string,
): Promise<() => Promise<boolean>> {
	await page.addInitScript((wanted) => {
		const look = () => {
			if (document.body?.textContent?.includes(wanted))
				window.sessionStorage.setItem("seen", "yes");
		};
		const everything = { childList: true, characterData: true, subtree: true };
		new MutationObserver(look).observe(document, everything);
	}, text);
	return () =>
		page.evaluate(() => window.sessionStorage.getItem("seen") !== null);
}

test("after one visit the app opens without a connection, behind the host's gate, too", async ({
	browser,
	request,
}, testInfo) => {
	front.putGateInFront();
	const { page: first, note } = await visitOnce(
		{ browser, request, testInfo },
		"kept",
	);
	const context = first.context();
	await first.close();

	front.disconnect();
	const page = await context.newPage();
	await configurePage(page, false);
	await page.goto("/");
	await expect(rowOf(page, note)).toBeVisible({ timeout: OPEN_MS });
	await rowOf(page, note).click();
	await expectNoteOpen(page, note);
	await expect(page.locator(".bn-editor")).toContainText(LINE);
});

test("logging out on the account page leaves nothing of the person in the browser", async ({
	browser,
	request,
}, testInfo) => {
	const { page } = await visitOnce(
		{ browser, request, testInfo },
		"logged-out",
	);
	await writeWithoutConnection(page);

	await page.goto("/account");
	expect(await keptNotes(page)).not.toEqual([]);
	await page.getByRole("button", { name: "Log out" }).click();
	await page.waitForURL(/\/login$/u, { timeout: OPEN_MS });
	await expect.poll(() => keptNotes(page), { timeout: OPEN_MS }).toEqual([]);

	// The app's settings go at its next start, which finds nobody logged in.
	await page.goto("/");
	await page.waitForURL(/\/login\?next=/u, { timeout: OPEN_MS });
	expect(await personalSettings(page)).toEqual([]);
	expect(await keptNotes(page)).toEqual([]);
});

test("a browser that was logged out from another one takes everything away at its next start", async ({
	browser,
	request,
}, testInfo) => {
	const { page } = await visitOnce(
		{ browser, request, testInfo },
		"logged-out-elsewhere",
	);
	await writeWithoutConnection(page);

	front.logOutFromElsewhere(OWNER);
	await page.goto("/");
	await page.waitForURL(/\/login$/u, { timeout: OPEN_MS });
	expect(await keptNotes(page)).toEqual([]);
	expect(await personalSettings(page)).toEqual([]);

	// Nothing of the change that was given up comes back with the next log-in.
	await logInLink(page, OWNER).click();
	await expect(noteList(page)).toBeVisible({ timeout: OPEN_MS });
	expect(await queuedEdits(page)).toEqual([]);
});

test("an open page whose person is logged out from another browser takes everything away and is left", async ({
	browser,
	request,
}, testInfo) => {
	const { page } = await visitOnce(
		{ browser, request, testInfo },
		"logged-out-open",
	);
	expect(await keptNotes(page)).not.toEqual([]);
	expect(await personalSettings(page)).not.toEqual([]);

	// The front also closes the connections that were opened with that session.
	front.logOutFromElsewhere(OWNER);
	front.dropLiveConnections();
	await page.waitForURL(/\/login$/u, { timeout: 2 * OPEN_MS });
	expect(await keptNotes(page)).toEqual([]);
	expect(await personalSettings(page)).toEqual([]);
});

test("a vault deleted on the account page leaves nothing in the browser for the next one", async ({
	browser,
	request,
}, testInfo) => {
	const { page, note } = await visitOnce(
		{ browser, request, testInfo },
		"vault-deleted",
	);
	await writeWithoutConnection(page);

	await page.goto("/account");
	await page.evaluate((key) => localStorage.setItem(key, "1"), OLD_SETTING);
	expect(await keptNotes(page)).not.toEqual([]);
	await page.getByRole("button", { name: "Delete vault" }).click();
	await page.waitForURL(/\/account\?vault=deleted$/u, { timeout: OPEN_MS });
	await expect.poll(() => keptNotes(page), { timeout: OPEN_MS }).toEqual([]);

	// The next vault has a note at the same place, with the text the unsent change was made to.
	front.setOwnVault(NEXT_VAULT);
	const loads = countLoads(page);
	await page.goto("/");
	await expect
		.poll(() => notedVault(page), { timeout: OPEN_MS })
		.toBe(NEXT_VAULT);
	await expectNextVaultWorks(page, request, note);
	expect(loads()).toBe(1);
});

test("a browser clears away a vault that was replaced elsewhere before it sends anything to the next one", async ({
	browser,
	request,
}, testInfo) => {
	const { page, note } = await visitOnce(
		{ browser, request, testInfo },
		"vault-replaced",
	);
	await page.evaluate((key) => localStorage.setItem(key, "1"), OLD_SETTING);
	await writeWithoutConnection(page);

	front.setOwnVault(NEXT_VAULT);
	const loads = countLoads(page);
	await page.goto("/");
	// It opens what it has, hears from the front that this vault is gone, and starts again.
	await expect.poll(loads, { timeout: OPEN_MS }).toBe(2);
	expect(await notedVault(page)).toBe(NEXT_VAULT);
	await expectNextVaultWorks(page, request, note);
	expect(loads()).toBe(2);
});

test("an open page notices that its vault is gone, and takes all of it away", async ({
	browser,
	request,
}, testInfo) => {
	const { page } = await visitOnce(
		{ browser, request, testInfo },
		"vault-gone",
	);
	expect(await keptNotes(page)).not.toEqual([]);

	// Deleted in another browser. The vault's server ends, and the connection to it with it.
	front.setOwnVault(null);
	front.dropLiveConnections();
	await page.waitForURL(/\/onboarding$/u, { timeout: 2 * OPEN_MS });
	expect(await keptNotes(page)).toEqual([]);
	expect(await personalSettings(page)).toEqual([ACCOUNT_NAMES]);
});

test("somebody else who logs in in the same browser never sees the first person's notes", async ({
	browser,
	request,
}, testInfo) => {
	const { page, note } = await visitOnce(
		{ browser, request, testInfo },
		"somebody-else",
	);
	await writeWithoutConnection(page);
	const hasShownIt = await watchFor(page, note.title);

	// The owner's session runs out without them logging out, and somebody else logs in.
	front.endSession(OWNER);
	await page.goto("/login");
	await logInLink(page, GRANTEE).click();
	// Nothing is theirs yet and nothing was shared with them, so they are led to a first vault.
	await page.waitForURL(/\/onboarding$/u, { timeout: OPEN_MS });
	expect(await hasShownIt()).toBe(false);

	front.disconnect();
	await page.goto("/");
	await expect(noteList(page)).toBeVisible({ timeout: OPEN_MS });
	await expect(page.getByTestId("vault-loading-skeleton")).toHaveCount(0);
	expect(await hasShownIt()).toBe(false);
	front.reconnect();
	expect(await noteContent(request, note)).not.toContain(UNSENT);

	// The owner's change waited for them, and goes out once they are back.
	await page.goto(`/login?${new URLSearchParams({ next: ownAddress(note) })}`);
	await logInLink(page, OWNER).click();
	await expectNoteOpen(page, note);
	expect(await hasShownIt()).toBe(true);
	await expect(page.locator(".bn-editor")).toContainText(`${LINE}${UNSENT}`);
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(`${LINE}${UNSENT}`);
});
