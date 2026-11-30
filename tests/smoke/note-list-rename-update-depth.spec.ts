import { expect, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVaultTauri,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

let vaultPath: string;

test.beforeEach(async ({ page }) => {
	vaultPath = createFixtureVaultCopy();
	await openFixtureVaultTauri(page, vaultPath);
});

test.afterEach(() => removeFixtureVaultCopy(vaultPath));

test("renaming a note filename from the note list and reloading the vault twice keeps the app usable @smoke", async ({
	page,
}) => {
	const errors: string[] = [];
	const collect = (message: string) => {
		if (/Maximum update depth|#185/.test(message)) errors.push(message);
	};
	page.on("pageerror", (error) => collect(error.message));
	page.on("console", (message) => {
		if (message.type() === "error") collect(message.text());
	});

	const noteList = page.getByTestId("note-list-container");
	await noteList.getByText("Alpha Project", { exact: true }).click();
	await noteList
		.getByText("Alpha Project", { exact: true })
		.click({ button: "right" });
	await page.getByText("Rename filename", { exact: true }).click();
	const input = page.getByTestId("note-list-rename-input");
	await expect(input).toBeVisible();
	await input.fill("alpha-project-renamed");
	await page.getByRole("button", { name: "Rename", exact: true }).click();

	await expect(page.getByTestId("note-list-rename-dialog")).toBeHidden();
	await expect(page.getByTestId("breadcrumb-filename-trigger")).toContainText(
		"alpha-project-renamed",
	);
	// The same menu command as Vault > Reload Vault, sent twice like the crash report.
	await page.waitForFunction(
		() => typeof window.__laputaTest?.dispatchBrowserMenuCommand === "function",
	);
	await page.evaluate(() => {
		window.__laputaTest?.dispatchBrowserMenuCommand?.("vault-reload");
		window.__laputaTest?.dispatchBrowserMenuCommand?.("vault-reload");
	});
	await expect(page.getByText(/Vault reloaded/).first()).toBeVisible();

	await expect(
		noteList.getByText("Alpha Project", { exact: true }),
	).toBeVisible();
	await expect(page.getByText("Something went wrong")).toHaveCount(0);
	expect(errors).toEqual([]);
});
