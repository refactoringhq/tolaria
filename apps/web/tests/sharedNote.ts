import { expect, type Locator, type Page } from "@playwright/test";
import { LINE, type VaultNote } from "./vaultNotes";

/** What the specs about sharing do with an open note and its Share dialog. */

export const OPEN_MS = 15_000;

export async function expectNoteOpen(
	page: Page,
	{ title }: VaultNote,
): Promise<void> {
	await expect(page.locator(".bn-editor h1").first()).toContainText(title, {
		timeout: OPEN_MS,
	});
}

export async function openNote(
	page: Page,
	address: string,
	note: VaultNote,
): Promise<void> {
	await page.goto(address, { waitUntil: "load" });
	await expectNoteOpen(page, note);
}

/** What a guest finds under "Shared with me". */
export function sharedRows(page: Page): Locator {
	return page.getByTestId("shared-notes-list").getByRole("option");
}

/** Someone without a vault of their own starts at what others share with them. */
export async function openFrontPage(page: Page): Promise<void> {
	await page.goto("/", { waitUntil: "load" });
	await page.waitForURL(/\/vaults\/v_e2e\//u, { timeout: OPEN_MS });
}

/** A phone has the list on screen first, as with a vault's own notes; elsewhere it stands beside the note. */
export async function openFromFrontPage(
	page: Page,
	note: VaultNote,
): Promise<void> {
	await openFrontPage(page);
	const phone = page.locator("html[data-phone-pane]");
	const row = sharedRows(page).filter({ hasText: note.title });
	await expect(row).toBeVisible({ timeout: OPEN_MS });
	if ((await phone.count()) > 0) await row.click();
	await expectNoteOpen(page, note);
}

/** The note in its owner's vault. */
export function ownAddress({ path }: VaultNote): string {
	return `/?note=${encodeURIComponent(path)}`;
}

/** The note for whoever it is shared with. */
export function sharedAddress({ path }: VaultNote): string {
	return `/vaults/v_e2e/?note=${encodeURIComponent(path)}`;
}

/** What someone without the vault may do with the open note, as the bar above it says. */
export async function expectNoteRole(page: Page, role: string): Promise<void> {
	await expect(
		page.getByTestId("shared-role-badge").filter({ visible: true }),
	).toHaveText(role, { timeout: OPEN_MS });
}

export async function expectReadOnly(
	page: Page,
	within = OPEN_MS,
): Promise<void> {
	await expect(page.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"false",
		{ timeout: within },
	);
}

/** Types behind the note's line, as a click there and the keyboard do it. */
export async function typeAtLine(page: Page, text: string): Promise<void> {
	await page
		.locator(".bn-editor .bn-inline-content", { hasText: LINE })
		.click();
	await page.keyboard.press("End");
	await page.keyboard.type(text);
}

export async function openShareDialog(page: Page): Promise<void> {
	await page.getByTestId("share-note-button").click({ timeout: OPEN_MS });
	await expect(page.getByTestId("share-dialog")).toBeVisible();
}

/** Waits until it has faded out: a click on Share before that opens and closes it again. */
export async function closeShareDialog(page: Page): Promise<void> {
	await page.keyboard.press("Escape");
	await expect(page.getByTestId("share-dialog")).toBeHidden();
}

/** Everything in the Share dialog fits its width: a line that doesn't would push the rest aside. */
export async function expectShareDialogFits(page: Page): Promise<void> {
	const hidden = await page
		.getByTestId("share-dialog")
		.evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth);
	expect(hidden).toBe(0);
}

export async function chooseOption(
	page: Page,
	trigger: string,
	option: string,
): Promise<void> {
	await page.getByTestId(trigger).click();
	await page.getByRole("option", { name: option, exact: true }).click();
}

export async function invite(page: Page, who: string): Promise<void> {
	await page.getByTestId("share-invitee").fill(who);
	await page.getByTestId("share-invite").click();
}
