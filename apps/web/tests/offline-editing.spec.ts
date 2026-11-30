import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import { REMOTE_URL } from "../playwright.config";
import { OFFLINE_ORIGIN, OfflineOrigin } from "./offlineOrigin";
import {
	AUTHORIZATION,
	configurePage,
	deleteNote,
	editor,
	isCached,
	noteList,
	openNote,
	serverContent,
	setDeviceOnline,
	uncachedAssets,
} from "./offlineSession";

/**
 * TOL-422: with the network gone the user keeps editing a note and creates another. Both
 * survive a reload while still offline, and reach the server when the network is back. If
 * the server's copy of the note changed meanwhile, both versions are kept: the server's at
 * the note's path, the offline one as a conflict copy, and the shell says so.
 */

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

interface OfflineNote {
	id: string;
	path: string;
	title: string;
	typed: string;
}

interface QueuedEdit {
	path: string;
	content: string;
	live: boolean;
}

function noteFor(projectName: string): OfflineNote {
	const id = `tol422-${projectName}-${Date.now()}`;
	return {
		id,
		path: `offline-edits/${id}.md`,
		title: `Offline ${id}`,
		typed: ` Typed offline ${id}.`,
	};
}

async function createNote(request: APIRequestContext, note: OfflineNote) {
	const response = await request.put(`/v1/files/${note.path}`, {
		headers: { ...AUTHORIZATION, "if-none-match": "*" },
		data: `# ${note.title}\n\nFirst line.\n`,
	});
	expect(response.ok()).toBe(true);
}

/** The server itself, for a change made elsewhere while this device has no network. */
async function changeOnServer(request: APIRequestContext, path: string, text: string) {
	const url = `${REMOTE_URL}/v1/files/${path}`;
	const current = await request.get(url, { headers: AUTHORIZATION });
	const etag = current.headers().etag ?? "*";
	const response = await request.put(url, {
		headers: { ...AUTHORIZATION, "if-match": etag },
		data: `${(await current.text()).trimEnd()}\n\n${text}\n`,
	});
	expect(response.ok()).toBe(true);
}

async function serverPaths(request: APIRequestContext): Promise<string[]> {
	const response = await request.get("/v1/files", { headers: AUTHORIZATION });
	const body = (await response.json()) as { files: { path: string }[] };
	return body.files.map((file) => file.path);
}

/** The phone shows the note or the list (TOL-193): back to the list there. */
async function showNoteList(page: Page): Promise<void> {
	const back = page.getByTestId("phone-back-to-notes");
	if (await back.isVisible()) await back.click();
}

/** The offline outbox as this device stored it: one record per note, in any version of the database. */
function queuedEdits(page: Page): Promise<QueuedEdit[]> {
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

async function queuedContent(page: Page, path: string): Promise<string> {
	const edits = await queuedEdits(page);
	return edits.find((edit) => edit.path === path)?.content ?? "";
}

/** First session, online: the worker takes over, and the note is opened so it is cached. */
async function visitOnline(context: BrowserContext, note: OfflineNote) {
	const page = await context.newPage();
	await configurePage(page, true);
	await page.goto("/", { waitUntil: "networkidle" });
	await expect(noteList(page).getByText(note.title, { exact: true })).toBeVisible({
		timeout: 10_000,
	});
	await expect
		.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), {
			timeout: 15_000,
		})
		.toBe(true);
	await openNote(page, note.title);
	await expect(editor(page)).toContainText("First line.", { timeout: 10_000 });
	await expect.poll(() => isCached(page, note.path), { timeout: 10_000 }).toBe(true);
	await expect.poll(() => uncachedAssets(page), { timeout: 15_000 }).toEqual([]);
	await page.close();
}

/** Next session, with the network gone: the shell and the list come from the device. */
async function startOffline(context: BrowserContext, note: OfflineNote): Promise<Page> {
	await origin.stop();
	const page = await context.newPage();
	await configurePage(page, false);
	await page.goto("/");
	await expect(noteList(page).getByText(note.title, { exact: true })).toBeVisible({
		timeout: 10_000,
	});
	return page;
}

/** Types at the end of the open note's first paragraph, offline, until the outbox has it. */
async function typeInOpenNote(page: Page, note: OfflineNote) {
	await expect(editor(page)).toContainText("First line.", { timeout: 10_000 });
	await expect(editor(page)).toHaveAttribute("contenteditable", "true");
	await editor(page).getByText("First line.").click();
	await page.keyboard.press("End");
	await page.keyboard.type(note.typed);
	await expect
		.poll(() => queuedContent(page, note.path), { timeout: 10_000 })
		.toContain(note.typed.trim());
}

async function typeOffline(page: Page, note: OfflineNote) {
	await openNote(page, note.title);
	await typeInOpenNote(page, note);
}

/** Creates a note offline and names it; resolves with the path it waits under. */
async function createOffline(page: Page, title: string): Promise<string> {
	await showNoteList(page);
	await page.getByRole("button", { name: "Create new note" }).first().click();
	const heading = editor(page).locator("h1, [data-content-type='heading']").first();
	await expect(heading).toBeVisible({ timeout: 10_000 });
	await heading.click();
	await page.keyboard.type(title);
	await expect(heading).toHaveText(title);
	await expect
		.poll(async () => (await queuedEdits(page)).find((edit) => edit.content.includes(title))?.path, {
			timeout: 10_000,
		})
		.toBeTruthy();
	const created = (await queuedEdits(page)).find((edit) => edit.content.includes(title));
	return created?.path ?? "";
}

async function openFreshSession(browser: Browser): Promise<Page> {
	const context = await browser.newContext({ baseURL: OFFLINE_ORIGIN });
	const page = await context.newPage();
	await configurePage(page, true);
	await page.goto("/");
	return page;
}

test("edits and new notes made offline survive a reload and reach the server on reconnect", async ({
	browser,
	context,
	request,
}, testInfo) => {
	const note = noteFor(testInfo.project.name);
	const newTitle = `Fresh ${note.id}`;
	await createNote(request, note);
	await visitOnline(context, note);
	const page = await startOffline(context, note);

	// Offline, nothing claims the vault is read-only, and the note is editable.
	const syncPill = page.getByTestId("status-sync-pill");
	await expect(syncPill).toHaveAttribute("data-state", "offline");
	await expect(syncPill).toHaveText("Offline · saved on this device");
	await expect(page.getByText(/read-only/i)).toHaveCount(0);
	await typeOffline(page, note);
	const newPath = await createOffline(page, newTitle);

	// A reload with the network still gone: both changes are still there.
	await page.reload();
	// A phone reopens the note of the URL first: back to the list once it has rendered.
	await expect
		.poll(
			async () => {
				await showNoteList(page);
				return noteList(page).getByText(newTitle, { exact: true }).isVisible();
			},
			{ timeout: 15_000 },
		)
		.toBe(true);
	await openNote(page, note.title);
	await expect(editor(page)).toContainText(note.typed.trim(), { timeout: 10_000 });
	await showNoteList(page);
	await openNote(page, newTitle);
	await expect(editor(page)).toContainText(newTitle, { timeout: 10_000 });

	// Back online: the outbox is sent, and a fresh session sees both.
	await origin.start();
	await setDeviceOnline(page, true);
	await expect
		.poll(() => serverContent(request, note.path), { timeout: 20_000 })
		.toContain(note.typed.trim());
	await expect.poll(() => serverPaths(request), { timeout: 20_000 }).toContain(newPath);
	expect(await serverContent(request, newPath)).toContain(newTitle);
	await expect.poll(() => queuedEdits(page), { timeout: 10_000 }).toEqual([]);

	const fresh = await openFreshSession(browser);
	await expect(noteList(fresh).getByText(newTitle, { exact: true })).toBeVisible({
		timeout: 10_000,
	});
	await openNote(fresh, note.title);
	await expect(editor(fresh)).toContainText(note.typed.trim(), { timeout: 10_000 });
	await fresh.context().close();
	await page.close();
	await deleteNote(request, note.path);
	await deleteNote(request, newPath);
});

test("an offline edit of a note that changed on the server meanwhile becomes a conflict copy", async ({
	context,
	request,
}, testInfo) => {
	const note = noteFor(testInfo.project.name);
	const serverLine = `Changed on the server ${note.id}.`;
	await createNote(request, note);
	await visitOnline(context, note);
	const page = await startOffline(context, note);
	await typeOffline(page, note);
	await changeOnServer(request, note.path, serverLine);

	await origin.start();
	await setDeviceOnline(page, true);

	// The shell names the copy; the server's version keeps the path, the offline one is next to it.
	const notice = page.getByTestId("conflict-copy-notice");
	await expect(notice).toBeVisible({ timeout: 20_000 });
	await expect(notice).toContainText(`${note.id} (conflict `);
	await expect(notice).toContainText("The note keeps the server's version.");
	const content = await serverContent(request, note.path);
	expect(content).toContain(serverLine);
	expect(content).not.toContain(note.typed.trim());
	const copies = (await serverPaths(request)).filter((path) =>
		path.startsWith(`offline-edits/${note.id} (conflict `),
	);
	expect(copies).toHaveLength(1);
	const copy = await serverContent(request, copies[0]);
	expect(copy).toContain(note.typed.trim());
	expect(copy).not.toContain(serverLine);
	await page.close();
	await deleteNote(request, note.path);
	await deleteNote(request, copies[0]);
});

test("a note open when the network drops stays editable and its live document sends the edit on reconnect", async ({
	context,
	request,
}, testInfo) => {
	const note = noteFor(testInfo.project.name);
	await createNote(request, note);
	const page = await context.newPage();
	await configurePage(page, true);
	await page.goto("/");
	await openNote(page, note.title);
	await expect(editor(page)).toContainText("First line.", { timeout: 10_000 });
	await expect(page.getByTestId("status-sync-pill")).toHaveAttribute("data-state", "synced", {
		timeout: 10_000,
	});

	await origin.stop();
	await setDeviceOnline(page, false);
	await typeInOpenNote(page, note);
	expect((await queuedEdits(page)).find((edit) => edit.path === note.path)).toMatchObject({
		live: true,
	});

	await origin.start();
	await setDeviceOnline(page, true);
	await expect
		.poll(() => serverContent(request, note.path), { timeout: 30_000 })
		.toContain(note.typed.trim());
	await expect.poll(() => queuedEdits(page), { timeout: 10_000 }).toEqual([]);
	const copies = (await serverPaths(request)).filter((path) =>
		path.startsWith(`offline-edits/${note.id} (conflict `),
	);
	expect(copies).toEqual([]);
	await page.close();
	await deleteNote(request, note.path);
});

test("an offline edit the server refuses for good is offered to copy, and the note syncs again", async ({
	context,
	request,
}, testInfo) => {
	// The refusal is staged with page.route, which WebKit cannot apply to a page its service
	// worker controls. What the page does with a refusal does not depend on the browser.
	test.skip(testInfo.project.name !== "chromium", "page.route misses service-worker pages in WebKit");
	const note = noteFor(testInfo.project.name);
	await createNote(request, note);
	await visitOnline(context, note);
	const page = await startOffline(context, note);
	await typeOffline(page, note);
	// The account lost write access meanwhile: the server refuses the note's write.
	await page.route(`**/v1/files/${note.path}`, (route) =>
		route.request().method() === "PUT"
			? route.fulfill({ status: 403, body: '{"error":"forbidden"}' })
			: route.continue(),
	);

	await origin.start();
	await setDeviceOnline(page, true);

	const notice = page.getByTestId("rejected-offline-edit-notice");
	await expect(notice).toBeVisible({ timeout: 20_000 });
	await expect(notice).toContainText(`refused your offline changes to ${note.id}.md`);
	await page.screenshot({ path: testInfo.outputPath("rejected-offline-edit.png") });
	await expect.poll(() => queuedEdits(page), { timeout: 10_000 }).toEqual([
		expect.objectContaining({ path: note.path, rejectedId: expect.any(String) }),
	]);
	expect(await serverContent(request, note.path)).not.toContain(note.typed.trim());

	await page.getByTestId("rejected-offline-edit-dismiss").click();
	await expect(notice).toHaveCount(0);
	await expect.poll(() => queuedEdits(page), { timeout: 10_000 }).toEqual([]);
	await page.close();
	await deleteNote(request, note.path);
});
