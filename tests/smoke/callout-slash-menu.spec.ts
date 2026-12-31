import { expect, type Page, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";
import { executeCommand, openCommandPalette } from "./helpers";

let tempVaultDir: string;

test.beforeEach(async ({ page }, testInfo) => {
	testInfo.setTimeout(90_000);
	tempVaultDir = createFixtureVaultCopy();
	await openFixtureVault(page, tempVaultDir);
	await page
		.locator('[data-testid="note-list-container"]')
		.getByText("Alpha Project", { exact: true })
		.click();
	await expect(page.locator(".bn-editor")).toBeVisible({ timeout: 5_000 });
});

test.afterEach(() => {
	removeFixtureVaultCopy(tempVaultDir);
});

async function openCalloutSubmenu(page: Page) {
	await page.locator(".bn-block-content").last().click();
	await page.keyboard.press("Enter");
	await page.keyboard.type("/");
	await expect(page.locator("#bn-suggestion-menu")).toBeVisible({
		timeout: 5_000,
	});
	await expect(page.locator("#tolaria-fatal-render-error")).toHaveCount(0);
	await page.keyboard.type("call");
	const calloutItem = page.getByRole("option", { name: /Callout/i });
	await expect(calloutItem).toBeVisible({ timeout: 5_000 });
	await calloutItem.click();
	const submenu = page.locator(".tolaria-slash-menu__submenu");
	await expect(submenu).toBeVisible({ timeout: 5_000 });
	return { calloutItem, submenu };
}

async function readRawNote(page: Page) {
	await openCommandPalette(page);
	await executeCommand(page, "Toggle Raw");
	return (await page.locator(".cm-line").allTextContents()).join("\n");
}

test("callout slash submenu opens on the right and inserts clean multiline markdown", async ({
	page,
}) => {
	const { calloutItem, submenu } = await openCalloutSubmenu(page);
	await expect
		.poll(async () => {
			const parentBounds = await calloutItem.boundingBox();
			const submenuBounds = await submenu.boundingBox();
			return Boolean(
				parentBounds &&
					submenuBounds &&
					submenuBounds.x >= parentBounds.x + parentBounds.width,
			);
		})
		.toBe(true);

	const submenuItems = submenu.getByRole("menuitem");
	await expect(submenuItems).toHaveCount(13);
	for (let index = 0; index < 13; index += 1) {
		await expect(submenuItems.nth(index).locator("svg")).toHaveCount(1);
	}

	await page.getByRole("menuitem", { name: "Tip" }).click();
	const callout = page.locator('.tolaria-callout[data-callout-type="tip"]');
	await expect(callout).toBeVisible();
	await expect(
		callout.getByRole("button", { name: "Change callout style" }),
	).toHaveCount(1);
	await expect
		.poll(async () =>
			callout.evaluate((element) => {
				const style = getComputedStyle(element);
				return (
					style.borderTopWidth === "0px" && style.borderLeftWidth === "0px"
				);
			}),
		)
		.toBe(true);
	await expect
		.poll(async () =>
			callout.evaluate((element) => {
				const header = element.querySelector<HTMLElement>(
					".tolaria-callout__header",
				);
				const body = element.querySelector<HTMLElement>(
					".tolaria-callout__body",
				);
				if (!header || !body) return false;
				return (
					Number.parseFloat(getComputedStyle(header).fontSize) >
					Number.parseFloat(getComputedStyle(body).fontSize)
				);
			}),
		)
		.toBe(true);

	await callout.locator(".tolaria-callout__body").click();
	await page.keyboard.type("First line");
	await page.keyboard.press("Shift+Enter");
	await page.keyboard.type("Second line");
	const rawContent = await readRawNote(page);

	expect(rawContent).toContain("> First line\n> Second line");
	expect(rawContent).not.toMatch(/\\$/mu);
});

test("callout style picker changes the style and the note keeps it after reopening", async ({
	page,
}) => {
	await openCalloutSubmenu(page);
	await page.getByRole("menuitem", { name: "Note" }).click();
	const callout = page.locator(".tolaria-callout").last();
	await expect(callout).toHaveAttribute("data-callout-type", "note");
	await page.keyboard.type("Keep the build green");
	await page.locator(".bn-block-content").first().click();

	await callout.getByRole("button", { name: "Change callout style" }).click();
	await page.getByRole("menuitemradio", { name: "Warning" }).click();
	const warning = page.locator('.tolaria-callout[data-callout-type="warning"]');
	await expect(warning).toHaveClass(/tolaria-callout--warning/u);
	await expect(warning.locator(".tolaria-callout__body")).toHaveText(
		"Keep the build green",
	);

	const noteList = page.locator('[data-testid="note-list-container"]');
	await noteList.getByText("Note B", { exact: true }).click();
	await expect(
		page.locator('.tolaria-callout[data-callout-type="warning"]'),
	).toHaveCount(0);
	await noteList.getByText("Alpha Project", { exact: true }).click();
	const reopened = page.locator(
		'.tolaria-callout[data-callout-type="warning"]',
	);
	await expect(reopened).toHaveClass(/tolaria-callout--warning/u);
	await expect(reopened.locator(".tolaria-callout__body")).toHaveText(
		"Keep the build green",
	);
	const rawContent = await readRawNote(page);
	expect(rawContent).toContain("> [!warning]\n> Keep the build green");
});
