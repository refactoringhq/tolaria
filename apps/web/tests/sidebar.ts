import { expect, type Locator, type Page } from "@playwright/test";

const SIDEBAR_MS = 15_000;

/** Brings the sidebar on screen: a phone shows it as a pane of its own, a tablet starts with it closed. */
export async function showSidebar(page: Page): Promise<void> {
	const vaultMenu = page
		.getByTestId("status-vault-trigger")
		.filter({ visible: true });
	const opener = page
		.getByTestId("phone-open-navigation")
		.or(page.getByRole("button", { name: "Expand sidebar" }))
		.filter({ visible: true });
	await expect(vaultMenu.or(opener).first()).toBeVisible({
		timeout: SIDEBAR_MS,
	});
	if (!(await vaultMenu.isVisible())) await opener.click();
	await expect(vaultMenu).toBeVisible();
}

/** As low as a phone's screen above its keyboard, so the sidebar's list has to scroll. */
export async function lowerScreen(page: Page): Promise<void> {
	const { width } = page.viewportSize() ?? { width: 0 };
	await page.setViewportSize({ width, height: 420 });
}

/** Nothing that floats at the bottom of the sidebar covers `row`: not the buttons, nor a pill above them. */
export async function expectClearOfFloatingControls(
	page: Page,
	row: Locator,
): Promise<void> {
	const controls = page
		.getByTestId("sidebar-utilities")
		.locator("button, [data-sidebar-pill]");
	const covered = async () => {
		const tops = await controls.evaluateAll((elements) =>
			elements.map((element) => element.getBoundingClientRect().top),
		);
		const box = await row.boundingBox();
		return (box?.y ?? Number.NaN) + (box?.height ?? 0) - Math.min(...tops);
	};
	await expect.poll(covered).toBeLessThanOrEqual(0);
}

/** The menu under the vault's name. */
export async function openVaultMenu(page: Page): Promise<Locator> {
	await showSidebar(page);
	await page.getByTestId("status-vault-trigger").click();
	const menu = page.getByTestId("vault-menu-popover");
	await expect(menu).toBeVisible();
	return menu;
}

/** Puts a tablet's sidebar away, in portrait where it floats over the note list too. */
export async function hideSidebar(page: Page): Promise<void> {
	const editor = await page.locator(".app__editor").boundingBox();
	if (!editor) throw new Error("no editor beside the sidebar");
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	if (height > width) {
		// A tap beside it, clear of the empty editor's buttons.
		await page.mouse.click(
			editor.x + editor.width / 2,
			editor.y + editor.height * 0.8,
		);
	} else {
		await page
			.locator(".app__note-list")
			.getByRole("button", { name: "Collapse sidebar" })
			.click();
	}
	await expect(page.locator(".app__sidebar")).toHaveCount(0);
}

/** Someone else's vault says under its name whose it is and what you can do there. */
export async function expectSharedRole(
	page: Page,
	role: string,
): Promise<void> {
	await expect(page.locator(".app")).toBeVisible({ timeout: SIDEBAR_MS });
	const wasClosed = (await page.locator(".app__sidebar").count()) === 0;
	if (wasClosed) await showSidebar(page);
	await expect(page.getByTestId("status-shared-role")).toHaveText(role, {
		timeout: SIDEBAR_MS,
	});
	if (wasClosed) await hideSidebar(page);
}
