import { expect, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

const INSERTED_TEXT = "configured-indent-width";
const FIXTURE_NOTE_TITLE = "Project";

test.use({ serviceWorkers: "block" });

let tempVaultDir: string;

test.beforeEach(async ({ page }) => {
	tempVaultDir = createFixtureVaultCopy();
	await openFixtureVault(page, tempVaultDir, { expectedReadyTitle: "Inbox" });
	await page.getByRole("button", { name: /All Notes/ }).click();
	await expect(
		page
			.getByTestId("note-list-container")
			.getByTestId("note-title-row")
			.getByText(FIXTURE_NOTE_TITLE, { exact: true }),
	).toBeVisible();
});

test.afterEach(() => {
	removeFixtureVaultCopy(tempVaultDir);
});

test("@smoke Tab inserts the configured indent width into a note", async ({
	page,
}) => {
	await page.getByRole("button", { name: "Open settings" }).click();

	const settingsPanel = page.getByTestId("settings-panel");
	await expect(settingsPanel).toBeVisible();
	await settingsPanel.getByRole("button", { name: "Appearance" }).click();

	const indentWidth = page.getByTestId("settings-editor-tab-indent-width");
	await expect(indentWidth).toHaveAttribute("data-value", "4");
	await indentWidth.click();
	await page.getByRole("option", { name: "2 spaces" }).click();
	await page.getByTestId("settings-save").click();
	await expect(settingsPanel).toHaveCount(0);

	await page
		.getByTestId("note-list-container")
		.getByText(FIXTURE_NOTE_TITLE, { exact: true })
		.click();
	const editor = page.locator(".bn-editor");
	await expect(editor).toBeVisible();
	await editor.locator("p.bn-inline-content").first().click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.press("Tab");
	await page.keyboard.insertText(INSERTED_TEXT);

	const insertedParagraph = editor
		.locator("p.bn-inline-content")
		.filter({ hasText: INSERTED_TEXT });
	await expect(insertedParagraph).toHaveCount(1);
	await expect
		.poll(() => insertedParagraph.evaluate((element) => element.textContent))
		.toBe(`  ${INSERTED_TEXT}`);
});
