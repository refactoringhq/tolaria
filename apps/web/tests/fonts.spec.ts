import { expect, test } from "@playwright/test";
import { COLLAB_TOKEN } from "../playwright.config";

/**
 * TOL-645: text comes in the font the app brings along, also on a computer that doesn't have it.
 * A browser only loads a font once some text on the page asks for it by the name it was given.
 */
test("the app's text is shown in the bundled Inter", async ({ page }) => {
	await page.addInitScript((token) => {
		window.TOLARIA_REMOTE_URL = window.location.origin;
		window.TOLARIA_REMOTE_TOKEN = token;
	}, COLLAB_TOKEN);
	await page.goto("/");
	await expect(page.getByTestId("note-list-container")).toBeVisible();

	const loadedFonts = () =>
		page.evaluate(() =>
			[...document.fonts]
				.filter(({ status }) => status === "loaded")
				.map(({ family }) => family.replaceAll('"', "")),
		);
	await expect.poll(loadedFonts).toContain("Inter");
});
