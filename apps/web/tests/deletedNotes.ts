import { expect, type Locator, type Page } from "@playwright/test";
import { commandKey } from "./commandPalette";
import { openVaultMenu } from "./sidebar";

/** Deleting the open note and the list "Recently deleted", for the specs and the UI catalog. */

export function toast(page: Page): Locator {
	return page.locator('[data-slot="toast"]');
}

/** The rows of "Recently deleted" that are there so far. */
export function deletedRows(page: Page): Locator {
	return page.getByTestId("deleted-notes-list").getByRole("option");
}

export function deletedRow(page: Page, title: string): Locator {
	return deletedRows(page).filter({ hasText: title });
}

/** The open note's own menu, and the question that comes before. */
export async function askToDelete(page: Page): Promise<Locator> {
	await page.getByRole("button", { name: "More note actions" }).click();
	await page.getByRole("menuitem", { name: "Delete this note" }).click();
	const question = page.getByTestId("confirm-delete-dialog");
	await expect(question).toBeVisible();
	// By its attribute: a menu that still fades away behind the question has no role any more.
	await expect(page.locator('[role="menu"]')).toHaveCount(0);
	return question;
}

/** On a phone the open note covers the list, and with it the way to the vault. */
export async function leaveNote(page: Page): Promise<void> {
	const back = page.getByTestId("phone-back-to-notes");
	if (await back.isVisible()) await back.click();
}

/** Right after the start the menu's rows arrive one after the other, and each moves those below it. */
async function whenStill(row: Locator): Promise<void> {
	await expect
		.poll(async () => {
			const before = await row.boundingBox();
			await row.page().waitForTimeout(400);
			const after = await row.boundingBox();
			return before !== null && before.y === after?.y;
		})
		.toBe(true);
}

/** From the vault's menu. */
export async function openDeletedNotes(page: Page): Promise<void> {
	await leaveNote(page);
	const menu = await openVaultMenu(page);
	const row = menu.getByText("Recently deleted");
	await whenStill(row);
	await row.click();
	await expect(page.getByTestId("deleted-notes-list")).toBeVisible();
}

/** With the button for a finger, and with the keys where there is no such button. */
export async function searchDeletedNotes(
	page: Page,
	query: string,
): Promise<void> {
	const list = page.getByTestId("deleted-notes-list");
	const button = list.getByRole("button", { name: "Search notes" });
	if (await button.isVisible()) await button.click();
	else await list.getByRole("listbox").press(`${commandKey()}+f`);
	await list.getByPlaceholder("Search notes...").fill(query);
}
