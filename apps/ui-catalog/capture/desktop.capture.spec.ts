import { expect, type Page, test } from "@playwright/test";
import type { CatalogTheme } from "../scenarios/schema.ts";
import { applyThemeOnPage, FragmentWriter } from "./captureHelpers.ts";

const THEMES: readonly CatalogTheme[] = ["light", "dark"];
const WAIT_MS = 15_000;
const MOD = process.platform === "darwin" ? "Meta" : "Control";

let writer: FragmentWriter;

test.beforeAll(async () => {
	writer = new FragmentWriter({
		runner: "desktop-app",
		platform: "desktop",
		source: "desktop-app",
		buildLabel: "Tolaria Desktop (Browser Shell)",
	});
	await writer.loadExisting();
});

async function dismissOpenOverlay(page: Page): Promise<void> {
	await page.keyboard.press("Escape");
	await page.waitForTimeout(140);
	await page.keyboard.press("Escape");
	await page.waitForTimeout(140);
}

async function clickIfVisible(
	page: Page,
	locator: ReturnType<Page["locator"]>,
	force = false,
): Promise<boolean> {
	const visible = await locator
		.first()
		.isVisible()
		.catch(() => false);
	if (!visible) return false;
	const clicked = await locator
		.first()
		.click({ force, timeout: 4000 })
		.then(() => true)
		.catch(() => false);
	if (!clicked) return false;
	await page.waitForTimeout(220);
	return true;
}

async function openDesktopShell(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await page.addInitScript((mode) => {
		window.localStorage.setItem("tolaria-theme", mode);
		window.localStorage.setItem("ff_graph_layout", "true");
		window.localStorage.setItem(
			"tolaria:claude-code-onboarding-dismissed",
			"1",
		);
		window.localStorage.setItem("tolaria_welcome_dismissed", "1");
	}, theme);
	await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
	await page.goto("/", { waitUntil: "load" });
	await expect(page.locator(".app")).toBeVisible({ timeout: WAIT_MS });
	await expect(page.getByTestId("sidebar-workspace-header")).toBeVisible({
		timeout: WAIT_MS,
	});
	await applyThemeOnPage(page, theme);
	await clickIfVisible(
		page,
		page.getByRole("button", { name: "Dismiss community invitation" }),
	);
	await clickIfVisible(
		page,
		page.getByRole("option", { name: /Build Laputa App/i }),
	);
	await expect(page.locator(".bn-editor").first()).toBeVisible({
		timeout: WAIT_MS,
	});
}

async function runCommandFromPalette(
	page: Page,
	query: string,
): Promise<boolean> {
	await dismissOpenOverlay(page);
	await page.keyboard.press(`${MOD}+k`);
	const input = page.locator('[data-command-palette="true"] input').first();
	const open = await input.isVisible({ timeout: 3000 }).catch(() => false);
	if (!open) return false;
	await input.fill(query);
	await page.waitForTimeout(200);
	const row = page
		.locator('[data-command-palette="true"] button[data-selected="true"]')
		.first();
	const hasMatch = await row.isVisible().catch(() => false);
	if (!hasMatch) {
		await dismissOpenOverlay(page);
		return false;
	}
	await row.click({ timeout: 3000 }).catch(() => undefined);
	await page.waitForTimeout(280);
	return true;
}

async function snap(
	page: Page,
	screenKey: string,
	theme: CatalogTheme,
): Promise<void> {
	await writer.recordScreenshot({
		page,
		screenKey,
		viewport: "desktop",
		theme,
	});
}

async function captureWorkspaceViews(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await snap(page, "desktop.workspace.default", theme);
	if (await clickIfVisible(page, page.getByTestId("status-vault-trigger"))) {
		await snap(page, "desktop.workspace.vault-switcher", theme);
		await dismissOpenOverlay(page);
	}
	if (
		await clickIfVisible(page, page.getByRole("button", { name: /^Inbox/u }))
	) {
		await snap(page, "desktop.workspace.inbox", theme);
	}
	if (
		await clickIfVisible(
			page,
			page.getByRole("button", { name: "demo-vault-v2", exact: true }),
		)
	) {
		await snap(page, "desktop.workspace.folders", theme);
	}
}

async function switchLayoutTo(
	page: Page,
	option: "list" | "kanban" | "calendar" | "graph",
	surfaceTestId: string,
): Promise<void> {
	await dismissOpenOverlay(page);
	if (!(await clickIfVisible(page, page.getByTestId("layout-menu-button")))) {
		return;
	}
	const opt = page.getByTestId(`layout-option-${option}`);
	if (!(await clickIfVisible(page, opt))) {
		await dismissOpenOverlay(page);
		return;
	}
	const surface = page.getByTestId(surfaceTestId);
	const shown = await surface.isVisible().catch(() => false);
	if (option === "calendar" && !shown) {
		await clickIfVisible(
			page,
			page.getByRole("button", { name: "Show by created date" }),
		);
	}
	await surface
		.waitFor({ state: "visible", timeout: 8000 })
		.catch(() => undefined);
	if (option === "graph") {
		await clickIfVisible(page, page.getByTestId("graph-zoom-fit"));
		await page.waitForTimeout(500);
	}
}

async function captureCollections(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await clickIfVisible(page, page.getByRole("button", { name: /^Types 12/u }));
	await snap(page, "desktop.collections.list", theme);

	await switchLayoutTo(page, "kanban", "kanban-board");
	await snap(page, "desktop.collections.kanban", theme);

	await switchLayoutTo(page, "calendar", "calendar-board");
	await snap(page, "desktop.collections.calendar", theme);

	await switchLayoutTo(page, "graph", "graph-layout");
	await snap(page, "desktop.collections.graph", theme);

	await switchLayoutTo(page, "list", "note-list-container");
	await clickIfVisible(page, page.getByRole("button", { name: /^Inbox/u }));
}

async function captureEditorViews(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await clickIfVisible(
		page,
		page.getByRole("option", { name: /Build Laputa App/i }),
	);
	await expect(page.locator(".bn-editor").first()).toBeVisible({
		timeout: WAIT_MS,
	});
	await snap(page, "desktop.editor.rich", theme);
	await snap(page, "desktop.editor.inspector", theme);

	await page.keyboard.press(`${MOD}+f`);
	await page.waitForTimeout(250);
	await snap(page, "desktop.editor.find", theme);
	await dismissOpenOverlay(page);

	const line = page.locator(".bn-editor .bn-inline-content").last();
	if (await clickIfVisible(page, line)) {
		await page.keyboard.press("End");
		await page.keyboard.press("Enter");
		await page.keyboard.type("/");
		await page.waitForTimeout(350);
		await snap(page, "desktop.editor.slash-menu", theme);
		await page.keyboard.press("Backspace");
		await page.keyboard.press("Backspace");
		await dismissOpenOverlay(page);
	}

	if (await runCommandFromPalette(page, "Toggle Raw Editor")) {
		await snap(page, "desktop.editor.raw", theme);
		await runCommandFromPalette(page, "Toggle Raw Editor");
	}
}

async function capturePaletteAndCreation(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await dismissOpenOverlay(page);
	await page.keyboard.press(`${MOD}+p`);
	await page
		.getByTestId("quick-open-palette")
		.waitFor({ state: "visible", timeout: 4000 })
		.catch(() => undefined);
	await snap(page, "desktop.commands.quick-open", theme);
	await dismissOpenOverlay(page);

	await page.keyboard.press(`${MOD}+k`);
	await page
		.locator('[data-command-palette="true"]')
		.waitFor({ state: "visible", timeout: 4000 })
		.catch(() => undefined);
	await snap(page, "desktop.commands.palette", theme);
	await dismissOpenOverlay(page);

	if (await runCommandFromPalette(page, "New Type")) {
		await snap(page, "desktop.commands.create-type", theme);
		await dismissOpenOverlay(page);
	}
	if (await runCommandFromPalette(page, "New Note")) {
		await snap(page, "desktop.commands.create-note", theme);
		await dismissOpenOverlay(page);
	}
	const viewsHeader = page.getByRole("button", { name: "VIEWS" });
	await viewsHeader.hover().catch(() => undefined);
	const createViewBtn = page.getByRole("button", { name: "Create view" });
	if (await clickIfVisible(page, createViewBtn, true)) {
		await snap(page, "desktop.commands.create-view", theme);
		await dismissOpenOverlay(page);
	}
}

async function captureGitAndAi(page: Page, theme: CatalogTheme): Promise<void> {
	await dismissOpenOverlay(page);
	if (await clickIfVisible(page, page.getByTestId("sidebar-sync"))) {
		await snap(page, "desktop.git.sync-menu", theme);
		await dismissOpenOverlay(page);
	}
	if (await runCommandFromPalette(page, "Go to Changes")) {
		await snap(page, "desktop.git.changes", theme);
	}
	if (await runCommandFromPalette(page, "Go to History")) {
		await snap(page, "desktop.git.pulse", theme);
	}
	if (await runCommandFromPalette(page, "Commit & Push")) {
		await snap(page, "desktop.git.commit", theme);
		await dismissOpenOverlay(page);
	}
	const aiBtn = page.getByRole("button", { name: "Open the AI panel" });
	if (await clickIfVisible(page, aiBtn)) {
		await page.waitForTimeout(300);
		await snap(page, "desktop.ai.panel", theme);
		await dismissOpenOverlay(page);
	}
	if (await runCommandFromPalette(page, "External AI Tools")) {
		await snap(page, "desktop.ai.mcp-setup", theme);
		await dismissOpenOverlay(page);
	}
}

async function captureSettingsGit(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	const scrollArea = page.getByTestId("settings-scroll-area");
	if (!(await scrollArea.isVisible().catch(() => false))) return;
	await scrollArea.evaluate((el) => {
		el.scrollTop = el.scrollHeight * 0.55;
	});
	await page.waitForTimeout(200);
	await snap(page, "desktop.settings.git", theme);
}

async function captureSettingsExport(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	const exportFolder = page.getByTestId("settings-export-folder");
	if (!(await exportFolder.isVisible().catch(() => false))) return;
	await exportFolder.scrollIntoViewIfNeeded();
	await page.waitForTimeout(200);
	await snap(page, "desktop.settings.export", theme);
}

async function captureSettings(page: Page, theme: CatalogTheme): Promise<void> {
	await dismissOpenOverlay(page);
	if (!(await clickIfVisible(page, page.getByTestId("status-settings"))))
		return;
	await page
		.getByTestId("settings-panel")
		.waitFor({ state: "visible", timeout: 4000 })
		.catch(() => undefined);
	await snap(page, "desktop.settings.appearance", theme);
	await captureSettingsGit(page, theme);
	await captureSettingsExport(page, theme);
	await dismissOpenOverlay(page);
}

async function captureSettingsAndDelete(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await captureSettings(page, theme);
	await clickIfVisible(page, page.getByRole("button", { name: /^Inbox/u }));
	await clickIfVisible(
		page,
		page.getByRole("option", { name: /Build Laputa App/i }),
	);
	if (await runCommandFromPalette(page, "Delete Note")) {
		await page
			.getByTestId("confirm-delete-dialog")
			.waitFor({ state: "visible", timeout: 4000 })
			.catch(() => undefined);
		await snap(page, "desktop.delete.confirm", theme);
		await dismissOpenOverlay(page);
	}
}

for (const theme of THEMES) {
	test(`captures Tolaria Desktop screens (${theme})`, async ({ page }) => {
		await openDesktopShell(page, theme);
		await captureWorkspaceViews(page, theme);
		await captureCollections(page, theme);
		await captureEditorViews(page, theme);
		await capturePaletteAndCreation(page, theme);
		await captureGitAndAi(page, theme);
		await captureSettingsAndDelete(page, theme);
	});
}
