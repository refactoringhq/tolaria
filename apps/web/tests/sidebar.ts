import { expect, type Page } from "@playwright/test";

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

/** Someone else's vault says under its name whose it is and what you can do there. */
export async function expectSharedRole(
	page: Page,
	role: string,
): Promise<void> {
	await expect(page.locator(".app")).toBeVisible({ timeout: SIDEBAR_MS });
	const sidebar = page.locator(".app__sidebar");
	const wasClosed = (await sidebar.count()) === 0;
	if (wasClosed) await showSidebar(page);
	await expect(page.getByTestId("status-shared-role")).toHaveText(role, {
		timeout: SIDEBAR_MS,
	});
	if (!wasClosed) return;
	await sidebar.getByRole("button", { name: "Collapse sidebar" }).click();
	await expect(sidebar).toHaveCount(0);
}
