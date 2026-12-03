import {
	type APIRequestContext,
	type BrowserContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";
import { OFFLINE_ORIGIN, OfflineOrigin } from "./offlineOrigin";
import {
	AUTHORIZATION,
	configurePage,
	deleteNote,
	editor,
	isCached,
	noteList,
	openNote,
	setDeviceOnline,
	uncachedAssets,
} from "./offlineSession";

/**
 * TOL-198: a note opened in an earlier session opens with the network gone, from the
 * service worker's cache, marked offline. A note never opened fails, which proves the
 * worker's own fetches are cut too, and one account's cached notes never reach another.
 * Editing offline is offline-editing.spec.ts (TOL-422).
 */

const CACHED = { path: "projects/heron.md", title: "Heron", body: "Owned by" };

test.describe.configure({ mode: "serial", retries: 0 });
test.use({ baseURL: OFFLINE_ORIGIN });

const origin = new OfflineOrigin();

test.beforeEach(async () => {
	await origin.start();
});

test.afterEach(async () => {
	await origin.stop().catch(() => {});
});

test.afterAll(async () => {
	await origin.dispose();
});

/** Status of an authorized note request made by the page, through the service worker. */
async function pageFetchStatus(
	page: Page,
	path: string,
	token = COLLAB_TOKEN,
): Promise<number | "failed"> {
	return page.evaluate(
		async ({ url, bearer }) => {
			try {
				const response = await fetch(url, {
					headers: { authorization: `Bearer ${bearer}` },
				});
				return response.status;
			} catch {
				return "failed" as const;
			}
		},
		{ url: `/v1/files/${path}`, bearer: token },
	);
}

/**
 * A note that exists on the server but that no session ever loaded: the app may prefetch
 * any note of the list, so the uncached one is written after the first session.
 */
async function createUnopenedNote(
	request: APIRequestContext,
	project: string,
): Promise<string> {
	const path = `offline-probe/${project}-${Date.now()}.md`;
	const response = await request.put(`/v1/files/${path}`, {
		headers: { ...AUTHORIZATION, "if-none-match": "*" },
		data: "# Never opened\n",
	});
	expect(response.ok()).toBe(true);
	return path;
}

/** First session, online: the worker takes over, and one note is opened. */
async function visitOnline(context: BrowserContext): Promise<void> {
	const page = await context.newPage();
	await configurePage(page, true);
	await page.goto("/", { waitUntil: "networkidle" });
	await expect(noteList(page).getByText(CACHED.title, { exact: true })).toBeVisible({
		timeout: 10_000,
	});
	await expect
		.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), {
			timeout: 15_000,
		})
		.toBe(true);
	await openNote(page, CACHED.title);
	await expect(editor(page)).toContainText(CACHED.body, { timeout: 10_000 });
	await expect.poll(() => isCached(page, CACHED.path), { timeout: 10_000 }).toBe(true);
	await expect.poll(() => uncachedAssets(page), { timeout: 15_000 }).toEqual([]);
	await page.close();
}

/** Next session, with the network gone: the shell and the list come from the device. */
async function startOffline(context: BrowserContext): Promise<Page> {
	await origin.stop();
	const page = await context.newPage();
	await configurePage(page, false);
	await page.goto("/");
	await expect(noteList(page).getByText(CACHED.title, { exact: true })).toBeVisible({
		timeout: 10_000,
	});
	return page;
}

test("opens the last vault with the network gone", async ({
	context,
	request,
}, testInfo) => {
	await visitOnline(context);
	const unopened = await createUnopenedNote(request, testInfo.project.name);
	const page = await startOffline(context);

	const syncPill = page.getByTestId("status-sync-pill");
	await expect(syncPill).toHaveAttribute("data-state", "offline");
	await expect(syncPill).not.toHaveAttribute("data-read-only");
	await expect(syncPill).toHaveText("Offline · saved on this device");
	await expect(page.getByTestId("vault-loading-skeleton")).toHaveCount(0);

	// The note opened in the earlier session reads from the cache.
	await openNote(page, CACHED.title);
	await expect(editor(page)).toContainText(CACHED.body, { timeout: 10_000 });

	// A note never opened is not there: the worker cannot reach the network either.
	expect(await pageFetchStatus(page, CACHED.path)).toBe(200);
	expect(await pageFetchStatus(page, unopened)).toBe("failed");

	// Back online, the same request reaches the server.
	await origin.start();
	await setDeviceOnline(page, true);
	await expect(syncPill).not.toHaveAttribute("data-state", "offline");
	expect(await pageFetchStatus(page, unopened)).toBe(200);
	await deleteNote(request, unopened);
	await page.close();
});

test("another account never gets this account's cached notes", async ({
	context,
}) => {
	await visitOnline(context);
	const page = await startOffline(context);

	expect(await pageFetchStatus(page, CACHED.path)).toBe(200);
	expect(await pageFetchStatus(page, CACHED.path, "another-account-token")).toBe(
		"failed",
	);
	await page.close();
});
