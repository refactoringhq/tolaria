import { expect, type Page, test } from "@playwright/test";

// A cold dev-server load can take well over 10 s on a busy machine.
const APP_READY_TIMEOUT = 30_000;

async function openFirstNote(page: Page) {
	await page.route("**/api/vault/ping", (route) =>
		route.fulfill({ status: 503 }),
	);
	await page.goto("/", { waitUntil: "domcontentloaded" });
	await expect(page.getByTestId("note-list-container")).toBeVisible({
		timeout: APP_READY_TIMEOUT,
	});
	await page.locator(".app__note-list .cursor-pointer").first().click();
	await expect(page.locator(".bn-editor h1").first()).toHaveText(
		"Build Laputa App",
		{ timeout: 10_000 },
	);
}

async function insertHeadingLink(page: Page, query: string, heading: string) {
	await page.locator(".bn-editor h1").first().click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.type(query);
	await expect(page.locator(".bn-editor")).toContainText(query);
	// Enter picks the first row: wait until the heading results replace the note results.
	const firstRowTitle = page.locator(".wikilink-menu span.truncate").first();
	await expect(firstRowTitle).toHaveText(heading);
	await page.keyboard.press("Enter");
}

function headingTop(page: Page, heading: string) {
	return page
		.locator(".bn-editor h2", { hasText: heading })
		.evaluate((element) => Math.round(element.getBoundingClientRect().top));
}

test.describe("wikilinks to a heading", () => {
	test.beforeEach(() => {
		test.setTimeout(60_000);
	});

	test("autocompletes headings after # and opens another note at the heading", async ({
		page,
	}) => {
		await openFirstNote(page);
		await insertHeadingLink(page, "[[Grow Newsletter#Not", "Notes");

		const link = page.locator('.wikilink[data-target="grow-newsletter#Notes"]');
		await expect(link).toHaveText("Grow Newsletter › Notes");
		await link.click({ modifiers: ["Control"] });

		await expect(page.locator(".bn-editor h1").first()).toHaveText(
			"Grow Newsletter",
		);
		await expect.poll(() => headingTop(page, "Notes")).toBeLessThan(300);
		await expect
			.poll(() =>
				page.evaluate(() => window.getSelection()?.anchorNode?.textContent),
			)
			.toBe("Notes");
	});

	test("scrolls to a heading of the same note", async ({ page }) => {
		await openFirstNote(page);
		await insertHeadingLink(page, "[[#Wiki", "Wiki-Links");

		const link = page.locator('.wikilink[data-target="#Wiki-Links"]');
		await expect(link).toHaveText("Wiki-Links");
		await link.focus();
		await page.keyboard.press("Enter");

		await expect.poll(() => headingTop(page, "Wiki-Links")).toBeLessThan(300);
	});
});
