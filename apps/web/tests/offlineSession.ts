import { type APIRequestContext, expect, type Page } from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";
import { syncPill, syncStatus } from "./syncStatus";

/** What offline.spec.ts and offline-editing.spec.ts share: the device's network and the vault. */

/**
 * The remote vault, and what the device reports about its connection: `navigator.onLine`
 * and the online/offline events, as a phone in airplane mode would.
 */
export async function configurePage(page: Page, online: boolean): Promise<void> {
	await page.addInitScript(
		({ token, startOnline }) => {
			window.TOLARIA_REMOTE_URL = window.location.origin;
			window.TOLARIA_REMOTE_TOKEN = token;
			window.localStorage.setItem("tolaria:claude-code-onboarding-dismissed", "1");
			let onLine = startOnline;
			Object.defineProperty(Navigator.prototype, "onLine", {
				configurable: true,
				get: () => onLine,
			});
			Reflect.set(window, "__setDeviceOnline", (next: boolean) => {
				onLine = next;
				window.dispatchEvent(new Event(next ? "online" : "offline"));
			});
		},
		{ token: COLLAB_TOKEN, startOnline: online },
	);
}

export async function setDeviceOnline(page: Page, online: boolean): Promise<void> {
	await page.evaluate((next) => {
		(Reflect.get(window, "__setDeviceOnline") as (value: boolean) => void)(next);
	}, online);
}

/** The pill says the device is offline and, opened, that changes are kept on it. */
export async function expectOfflinePill(page: Page): Promise<void> {
	await expect(syncStatus(page)).toHaveAttribute("data-sync", "offline");
	const pill = syncPill(page);
	await expect(pill).toHaveText("Offline");
	await pill.click();
	const description = page.getByTestId("sync-description");
	await expect(description).toHaveText(
		"No internet connection. Your changes are saved on this device and sent when you reconnect.",
	);
	await page.keyboard.press("Escape");
	await expect(description).toHaveCount(0);
}

export function noteList(page: Page) {
	return page.getByTestId("note-list-container");
}

export function editor(page: Page) {
	return page.locator(".bn-editor");
}

export async function openNote(page: Page, title: string): Promise<void> {
	await noteList(page).getByText(title, { exact: true }).click();
}

/** The phone shows the note or the list (TOL-193): back to the list there. */
export async function showNoteList(page: Page): Promise<void> {
	const back = page.getByTestId("phone-back-to-notes");
	if (await back.isVisible()) await back.click();
}

export interface QueuedEdit {
	path: string;
	content: string;
	live: boolean;
}

/** The offline outbox as this device stored it: one record per note, in any version of the database. */
export function queuedEdits(page: Page): Promise<QueuedEdit[]> {
	return page.evaluate(
		() =>
			new Promise<QueuedEdit[]>((resolve) => {
				const open = indexedDB.open("tolaria-offline-edits");
				open.onerror = () => resolve([]);
				open.onsuccess = () => {
					const db = open.result;
					if (!db.objectStoreNames.contains("outbox")) {
						db.close();
						resolve([]);
						return;
					}
					const read = db.transaction("outbox", "readonly").objectStore("outbox").getAll();
					read.onsuccess = () => {
						db.close();
						resolve(read.result as QueuedEdit[]);
					};
					read.onerror = () => resolve([]);
				};
			}),
	);
}

export const AUTHORIZATION = { authorization: `Bearer ${COLLAB_TOKEN}` };

export async function serverContent(request: APIRequestContext, path: string) {
	const response = await request.get(`/v1/files/${path}`, {
		headers: AUTHORIZATION,
	});
	expect(response.status()).toBe(200);
	return response.text();
}

export async function deleteNote(request: APIRequestContext, path: string) {
	const current = await request.get(`/v1/files/${path}`, {
		headers: AUTHORIZATION,
	});
	const etag = current.headers().etag;
	if (!current.ok() || !etag) return;
	await request.delete(`/v1/files/${path}`, {
		headers: { ...AUTHORIZATION, "if-match": etag },
	});
}

export async function isCached(page: Page, path: string): Promise<boolean> {
	return page.evaluate(
		async (url) => !!(await caches.match(new URL(url, location.origin).href)),
		`/v1/files/${path}`,
	);
}

/**
 * The built files this page loaded that the worker has not cached yet. The worker caches
 * them in the background after it takes control; a visit that ends sooner leaves the next
 * offline start without them (the editor's lazily loaded CSS, for one).
 */
export function uncachedAssets(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const assets = performance
			.getEntriesByType("resource")
			.map((entry) => entry.name)
			.filter((url) => url.startsWith(`${location.origin}/assets/`));
		const missing: string[] = [];
		for (const url of assets) {
			if (!(await caches.match(url, { ignoreVary: true }))) missing.push(url);
		}
		return missing;
	});
}
