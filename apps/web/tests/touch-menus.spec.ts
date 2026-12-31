import {
	type APIRequestContext,
	expect,
	type Locator,
	type Page,
	type TestInfo,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";
import {
	expectClearOfFloatingControls,
	lowerScreen,
	showSidebar,
} from "./sidebar";
import { isPhone, isTouch, longPress } from "./touch";
import { noteExists, VaultNotes } from "./vaultNotes";

/**
 * TOL-669: the menu of a note, a favorite, a view, a type or a folder is completely on the screen,
 * wherever on its row the finger rests. On a phone a held folder leaves the sidebar where it is,
 * as the names its menu asks for are typed there. With a mouse a menu opens where it was clicked.
 */

// The service worker would keep a copy of the page, without the vault server set below.
test.use({ serviceWorkers: "block" });
test.describe.configure({ retries: 0 });

/** Near both ends of a row, and right beside its middle, where a menu has the least room. */
const ALONG_A_ROW = [0.05, 0.49, 0.51, 0.95];

interface Rows {
	/** The folder with the note in it. */
	folder: string;
	/** The title of the note, a favorite. */
	note: string;
	view: string;
}

interface MenuRow {
	row: Locator;
	menu: string;
}

/** Runs `check` in a vault with a row of every kind that has a menu. */
async function withRows(
	page: Page,
	request: APIRequestContext,
	testInfo: TestInfo,
	check: (rows: Rows) => Promise<void>,
): Promise<void> {
	const files = new VaultNotes();
	const folder = `held-${testInfo.project.name}-${Date.now()}`;
	const rows = { folder, note: `Note ${folder}`, view: `View ${folder}` };
	await page.addInitScript((token) => {
		window.TOLARIA_REMOTE_URL = window.location.origin;
		window.TOLARIA_REMOTE_TOKEN = token;
	}, COLLAB_TOKEN);
	try {
		await files.addFile(
			request,
			`${folder}/note.md`,
			`---\ntype: Project\n_favorite: true\n_favorite_index: 0\n---\n# ${rows.note}\n`,
		);
		await files.addFile(
			request,
			`views/${folder}.yml`,
			`name: ${rows.view}\nicon: rocket\ncolor: blue\nfilters:\n  all:\n    - field: type\n      op: equals\n      value: Project\n`,
		);
		await page.goto("/");
		await expect(noteRow(page, rows)).toBeVisible({ timeout: 20_000 });
		await check(rows);
	} finally {
		await files.deleteFolder(request, folder);
		await files.deleteAll(request);
	}
}

function noteRow(page: Page, { folder }: Rows): Locator {
	return page
		.getByTestId("note-list-container")
		.locator(`[data-note-path$="${folder}/note.md"]`);
}

function folderRow(page: Page, { folder }: Rows): Locator {
	return page.getByTestId(`folder-row:${folder}`);
}

function menuRows(page: Page, rows: Rows): MenuRow[] {
	const sidebar = page.locator(".app__sidebar");
	return [
		{ row: noteRow(page, rows), menu: "note-list-context-menu" },
		{
			row: sidebar.locator("button", { hasText: rows.note }),
			menu: "sidebar-favorite-context-menu",
		},
		{
			row: sidebar.locator("button", { hasText: rows.view }),
			menu: "sidebar-view-context-menu",
		},
		{
			row: sidebar.locator('[data-note-drop-type="Project"] > div'),
			menu: "sidebar-type-context-menu",
		},
		{ row: folderRow(page, rows), menu: "folder-context-menu" },
	];
}

/** A phone and a tablet show the note list first, and the sidebar when asked for. */
async function bringIntoView(page: Page, row: Locator): Promise<void> {
	if (!(await row.isVisible())) await showSidebar(page);
	await row.scrollIntoViewIfNeeded();
}

async function closeMenu(page: Page, menu: Locator): Promise<void> {
	await page.keyboard.press("Escape");
	await expect(menu).toHaveCount(0);
}

async function expectMenuOnScreen(
	page: Page,
	{ row, menu: name }: MenuRow,
): Promise<void> {
	const menu = page.getByTestId(name);
	for (const along of ALONG_A_ROW) {
		await bringIntoView(page, row);
		await longPress(page, row, menu, along);
		await expect
			.soft(menu, `${name} with the finger at ${along} of the row`)
			.toBeInViewport({ ratio: 1 });
		await closeMenu(page, menu);
	}
}

async function expectMenuAtMouse(
	page: Page,
	{ row, menu: name }: MenuRow,
): Promise<void> {
	const menu = page.getByTestId(name);
	await bringIntoView(page, row);
	const box = await row.boundingBox();
	await row.click({ button: "right", position: { x: 40, y: 12 } });
	await expect(menu).toBeVisible();
	const opened = await menu.boundingBox();
	expect(Math.round(opened?.x ?? 0), name).toBe(Math.round((box?.x ?? 0) + 40));
	await closeMenu(page, menu);
}

/** Runs `check` for the menu of every kind of row. */
async function forEveryMenu(
	page: Page,
	request: APIRequestContext,
	testInfo: TestInfo,
	check: (page: Page, row: MenuRow) => Promise<void>,
): Promise<void> {
	await withRows(page, request, testInfo, async (rows) => {
		for (const row of menuRows(page, rows)) await check(page, row);
	});
}

test("touch: a menu is completely on the screen, wherever the finger is", async ({
	page,
	request,
}, testInfo) => {
	test.skip(!isTouch(testInfo), "touch layouts only");
	test.slow();
	await forEveryMenu(page, request, testInfo, expectMenuOnScreen);
});

test("mouse: a menu opens where it was clicked", async ({
	page,
	request,
}, testInfo) => {
	test.skip(isTouch(testInfo), "mouse layouts only");
	await forEveryMenu(page, request, testInfo, expectMenuAtMouse);
});

async function chooseInFolderMenu(
	page: Page,
	rows: Rows,
	entry: string,
): Promise<void> {
	const menu = page.getByTestId("folder-context-menu");
	const row = folderRow(page, rows);
	await bringIntoView(page, row);
	// Right above the floating buttons, where a name field has the least room.
	await row.evaluate((element) => element.scrollIntoView({ block: "end" }));
	await longPress(page, row, menu);
	await menu.getByRole("button", { name: entry }).tap();
}

async function expectNameFieldOnScreen(
	page: Page,
	testId: string,
): Promise<void> {
	const field = page.getByTestId(testId);
	await expect(field).toBeInViewport({ ratio: 1 });
	await expectClearOfFloatingControls(page, field);
	await expect(page.locator("html")).toHaveAttribute(
		"data-phone-pane",
		"navigation",
	);
	await field.press("Escape");
	await expect(field).toHaveCount(0);
}

test("phone: a name asked for by the menu of a folder can be seen while it is typed", async ({
	page,
	request,
}, testInfo) => {
	test.skip(!isPhone(testInfo), "phone layout only");
	await lowerScreen(page);
	await withRows(page, request, testInfo, async (rows) => {
		await chooseInFolderMenu(page, rows, "Rename folder...");
		await expectNameFieldOnScreen(page, "rename-folder-input");
		await chooseInFolderMenu(page, rows, "Create a new folder in this folder");
		await expectNameFieldOnScreen(page, "new-folder-input");
	});
});

test("phone: a note created from the menu of a folder is on the screen", async ({
	page,
	request,
}, testInfo) => {
	test.skip(!isPhone(testInfo), "phone layout only");
	const openPath = () => new URL(page.url()).searchParams.get("note") ?? "";
	await withRows(page, request, testInfo, async (rows) => {
		await chooseInFolderMenu(page, rows, "Create a new note in this folder");
		await expect.poll(openPath).toContain(`${rows.folder}/untitled-note-`);
		await expect(page.locator(".bn-editor")).toBeInViewport();
		await expect
			.poll(() => noteExists(request, { path: openPath(), title: "" }))
			.toBe(true);
	});
});
