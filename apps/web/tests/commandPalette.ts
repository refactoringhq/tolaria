import { expect, type Locator, type Page, test } from "@playwright/test";

/** The command palette as the specs use it. */

/** Opens it and answers its search field. WebKit's devices report a Mac, an iPhone or an iPad. */
export async function openPalette(page: Page): Promise<Locator> {
	const onChrome = test.info().project.name === "chromium";
	await page.keyboard.press(onChrome ? "Control+k" : "Meta+k");
	const search = page.getByPlaceholder("Type a command...");
	await expect(search).toBeVisible();
	return search;
}

/** The commands it lists at the moment. */
export function paletteCommands(page: Page): Locator {
	return page.locator("[data-command-palette] [data-selected]");
}

/** Whoever types a command's name isn't offered it. */
export async function expectNoCommand(
	page: Page,
	search: Locator,
	name: string,
): Promise<void> {
	await search.fill(name);
	await expect(search).toHaveValue(name);
	await expect(paletteCommands(page).filter({ hasText: name })).toHaveCount(0);
}
