import {
	type APIRequestContext,
	type Browser,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";
import { OWNER } from "../../web/tests/shareFront.ts";
import { showSidebar } from "../../web/tests/sidebar.ts";
import { syncPill } from "../../web/tests/syncStatus.ts";
import { applyThemeOnPage } from "./captureHelpers.ts";
import {
	type CaptureContext,
	clickIfPresent,
	createSeededNote,
	OPEN_MS,
	ownAddress,
	type SeededNote,
	type WebStage,
} from "./webStage.ts";

/** The owner's own workspace: its frame, menus and layouts, and what it says without a connection. */

const WEB_LAYOUTS = [
	{ option: "kanban", key: "web.collections.kanban", surface: "kanban-board" },
	{
		option: "calendar",
		key: "web.collections.calendar",
		surface: "calendar-board",
	},
	{ option: "graph", key: "web.collections.graph", surface: "graph-layout" },
] as const;

async function captureSingleWebLayout(
	stage: WebStage,
	page: Page,
	item: (typeof WEB_LAYOUTS)[number],
	ctx: CaptureContext,
): Promise<void> {
	const menuBtn = page.getByTestId("layout-menu-button");
	if (!(await clickIfPresent(menuBtn))) return;
	const option = page.getByTestId(`layout-option-${item.option}`);
	if (!(await clickIfPresent(option))) {
		await page.keyboard.press("Escape");
		return;
	}
	const surface = page.getByTestId(item.surface);
	const shown = await surface.isVisible().catch(() => false);
	if (item.option === "calendar" && !shown) {
		await clickIfPresent(
			page.getByRole("button", { name: "Show by created date" }),
		);
	}
	await surface
		.waitFor({ state: "visible", timeout: 8000 })
		.catch(() => undefined);
	if (item.option === "graph") {
		await clickIfPresent(page.getByTestId("graph-zoom-fit"));
		await page.waitForTimeout(450);
	}
	await stage.snap(page, item.key, ctx);
}

async function captureWebCollectionLayouts(
	stage: WebStage,
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await page.goto("/", { waitUntil: "load" });
	await expect(page.getByTestId("note-list-container")).toBeVisible({
		timeout: OPEN_MS,
	});
	await applyThemeOnPage(page, ctx.theme);
	await stage.snap(page, "web.collections.list", ctx);
	const hasLayoutBtn = await page
		.getByTestId("layout-menu-button")
		.isVisible()
		.catch(() => false);
	if (!hasLayoutBtn) return;
	for (const item of WEB_LAYOUTS) {
		await captureSingleWebLayout(stage, page, item, ctx);
	}
	if (await clickIfPresent(page.getByTestId("layout-menu-button"))) {
		const list = page.getByTestId("layout-option-list");
		await clickIfPresent(list);
		// The menu gives the focus back once it is gone, which would close the next menu.
		await expect(list).toHaveCount(0);
	}
}

async function captureOverflowModal(params: {
	stage: WebStage;
	page: Page;
	menuItem: Locator;
	targetTestId: string;
	screenKey: string;
	ctx: CaptureContext;
}): Promise<void> {
	const { stage, page, menuItem, targetTestId, screenKey, ctx } = params;
	await page.getByTestId("breadcrumb-overflow-menu-trigger").click();
	if (!(await clickIfPresent(menuItem))) return;
	await page
		.getByTestId(targetTestId)
		.waitFor({ state: "visible", timeout: 5000 })
		.catch(() => undefined);
	await stage.snap(page, screenKey, ctx);
	await page.keyboard.press("Escape");
}

async function captureNoteOverflowActions(
	stage: WebStage,
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	const hasOverflow = await page
		.getByTestId("breadcrumb-overflow-menu-trigger")
		.isVisible()
		.catch(() => false);
	if (!hasOverflow) return;

	await captureOverflowModal({
		stage,
		page,
		menuItem: page.getByTestId("note-history-menu-item"),
		targetTestId: "note-history-drawer",
		screenKey: "web.history.drawer",
		ctx,
	});
	await captureOverflowModal({
		stage,
		page,
		menuItem: page.getByRole("menuitem", { name: /Delete/i }),
		targetTestId: "confirm-delete-dialog",
		screenKey: "delete.confirm",
		ctx,
	});
}

/** The vault's menu under its name, and the dialog that gives it another one. */
async function captureVaultMenu(
	stage: WebStage,
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await showSidebar(page);
	await page.getByTestId("status-vault-trigger").click();
	const menu = page.getByTestId("vault-menu-popover");
	await expect(menu).toBeVisible();
	await stage.snap(page, "vault.menu", ctx);
	if (ctx.viewport !== "tablet") {
		await menu.getByTestId("vault-menu-rename").click();
		await expect(page.getByTestId("rename-vault-dialog")).toBeVisible();
		await stage.snap(page, "vault.rename", ctx);
	}
	await page.keyboard.press("Escape");
}

function accountButton(page: Page): Locator {
	return page.getByTestId("account-button").filter({ visible: true });
}

async function openAccountMenu(page: Page): Promise<Locator> {
	await accountButton(page).click();
	const menu = page.getByTestId("account-menu");
	await expect(menu).toBeVisible();
	return menu;
}

async function captureAccountMenuAndSettings(
	stage: WebStage,
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await expect(accountButton(page)).toHaveText("OO", { timeout: OPEN_MS });
	await openAccountMenu(page);
	await stage.snap(page, "account.menu", ctx);
	await page.keyboard.press("Escape");

	await page.getByTestId("status-settings").click();
	await expect(page.getByTestId("settings-panel")).toBeVisible();
	await stage.snap(page, "web.settings.capabilities", ctx);
	await page.keyboard.press("Escape");
}

/** A change made without a connection: the pill explains it, and logging out warns about it. */
async function captureUnsentChange(
	stage: WebStage,
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await stage.goOffline(page);
	await page.locator(".bn-editor .bn-inline-content").last().click();
	await page.keyboard.press("End");
	await page.keyboard.type(" Ask Priya about the dates.");
	await syncPill(page).click({ timeout: OPEN_MS });
	await expect(page.getByTestId("sync-description")).toBeVisible();
	await stage.snap(page, "web.workspace.sync-popover", ctx);
	await page.keyboard.press("Escape");

	await clickIfPresent(page.getByTestId("phone-back-to-notes"));
	await showSidebar(page);
	const menu = await openAccountMenu(page);
	await menu.getByTestId("account-menu-log-out").click();
	await expect(page.getByTestId("log-out-dialog")).toBeVisible();
	await stage.snap(page, "account.log-out", ctx);
}

async function openOwnNote(
	stage: WebStage,
	browser: Browser,
	note: SeededNote,
	ctx: CaptureContext,
): Promise<Page> {
	const owner = { browser, user: OWNER, ctx };
	const page = await stage.openNote(owner, ownAddress(note), note);
	// The note is there before the front has said who may share it.
	await expect(page.getByTestId("share-note-button")).toBeVisible({
		timeout: OPEN_MS,
	});
	return page;
}

export async function captureWorkspace(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	const note = await createSeededNote(request, "roadmap", "Product Roadmap");
	const page = await openOwnNote(stage, browser, note, ctx);
	await stage.snap(page, "web.workspace.frame", ctx);
	await stage.snap(page, "onboarding.ready", ctx);
	const tablet = ctx.viewport === "tablet";
	if (!tablet) {
		await stage.snap(page, "login.return-to-note", ctx);
		await captureNoteOverflowActions(stage, page, ctx);
	}
	await captureWebCollectionLayouts(stage, page, ctx);
	await captureVaultMenu(stage, page, ctx);
	if (tablet) return;
	await captureAccountMenuAndSettings(stage, page, ctx);
	const travelling = await openOwnNote(stage, browser, note, ctx);
	await captureUnsentChange(stage, travelling, ctx);
}
