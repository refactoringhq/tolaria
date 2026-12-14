import { expect, type Page, test } from "@playwright/test";

// A cold dev-server load can take well over 10 s on a busy machine.
const APP_READY_TIMEOUT = 30_000;
const EDIT_LINK = "Edit link";
// Picking a note from the [[ menu stores its file stem as the link target.
const OLD_TARGET = "grow-newsletter";
const NEW_TARGET = "write-weekly-essays";

function linkTo(page: Page, target: string) {
	return page.locator(`.bn-editor .wikilink[data-target="${target}"]`);
}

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

async function pickFirstSuggestion(page: Page, title: string) {
	await expect(page.locator(".wikilink-menu span.truncate").first()).toHaveText(
		title,
	);
	await page.keyboard.press("Enter");
}

async function insertLinkAndPutCursorAtItsEnd(page: Page) {
	await page.locator(".bn-editor h1").first().click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.type("[[Grow Newsletter");
	await pickFirstSuggestion(page, "Grow Newsletter");
	// The picker adds a space after the link: step back over it.
	await page.keyboard.press("ArrowLeft");
}

test.describe("editing an existing wikilink in the rich editor", () => {
	test.beforeEach(() => {
		test.setTimeout(60_000);
	});

	test("changes the link target from the edit action and opens the new note @smoke", async ({
		page,
	}) => {
		await openFirstNote(page);
		await insertLinkAndPutCursorAtItsEnd(page);

		const editButton = page.getByRole("button", { name: EDIT_LINK });
		await expect(editButton).toBeVisible();
		await editButton.click();

		await expect(page.locator(".bn-editor")).toContainText(`[[${OLD_TARGET}`);
		for (let index = 0; index < OLD_TARGET.length; index += 1) {
			await page.keyboard.press("Backspace");
		}
		await page.keyboard.type("Write Weekly");
		await pickFirstSuggestion(page, "Write Weekly Essays");

		const editedLink = linkTo(page, NEW_TARGET);
		await expect(editedLink).toHaveText("Write Weekly Essays");
		await expect(linkTo(page, OLD_TARGET)).toHaveCount(0);
		await expect(page.locator(".bn-editor")).not.toContainText(
			`[[${OLD_TARGET}`,
		);

		await editedLink.click({ modifiers: ["Control"] });
		await expect(page.locator(".bn-editor h1").first()).toHaveText(
			"Write Weekly Essays",
		);
	});

	test("puts the original link back when an edited query is cancelled", async ({
		page,
	}) => {
		await openFirstNote(page);
		await insertLinkAndPutCursorAtItsEnd(page);

		await page.getByRole("button", { name: EDIT_LINK }).click();
		await expect(page.locator(".wikilink-menu")).toBeVisible();
		// Changing the query before cancelling must still bring the link back.
		await page.keyboard.press("Backspace");
		await page.keyboard.type("x");
		await page.keyboard.press("Escape");

		await expect(page.locator(".wikilink-menu")).toHaveCount(0);
		await expect(linkTo(page, OLD_TARGET)).toHaveText("Grow Newsletter");
		await expect(page.locator(".bn-editor")).not.toContainText(
			`[[${OLD_TARGET}`,
		);
	});
});
