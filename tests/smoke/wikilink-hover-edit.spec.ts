import { expect, test } from "@playwright/test";

test("@smoke edit action appears on a hovered rich-editor wikilink", async ({
	page,
}) => {
	test.setTimeout(70_000);
	await page.route("**/api/vault/ping", (route) =>
		route.fulfill({ status: 503 }),
	);
	await gotoApp(page);
	await page.getByRole("button", { name: /All Notes/ }).click({ force: true });
	const noteList = page.getByTestId("note-list-container");
	await expect(noteList).toBeVisible({ timeout: 30_000 });
	await noteList
		.getByText("Grow Newsletter", { exact: true })
		.click({ force: true });
	const editor = page.locator(".bn-editor");
	await expect(editor).toBeVisible({ timeout: 5_000 });
	const wikilink = editor.locator(".wikilink[data-target]").first();
	await expect(wikilink).toBeVisible({ timeout: 5_000 });
	await wikilink.hover();

	const editAction = page.getByRole("button", { name: "Edit link" });
	await expect(editAction).toBeVisible({ timeout: 1_000 });
});

async function gotoApp(page: import("@playwright/test").Page): Promise<void> {
	for (let attempt = 0; attempt < 4; attempt += 1) {
		try {
			await page.goto("/", { waitUntil: "domcontentloaded", timeout: 15_000 });
			return;
		} catch (error) {
			if (attempt === 3) throw error;
			await page.waitForTimeout(250);
		}
	}
}
