import { expect, type Locator, type Page, test } from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	expectNoteOpen,
	expectNoteRole,
	expectReadOnly,
	OPEN_MS,
	openNote,
	ownAddress,
	sharedAddress,
	typeAtLine,
} from "./sharedNote";
import {
	type FrontUser,
	GRANTEE,
	GUEST_USERS,
	OWNER,
	ShareFront,
} from "./shareFront";
import { STRIPE_TITLE } from "./shareFrontSubscription";
import { expectSharedRole } from "./sidebar";
import {
	LINE,
	noteContent,
	shot,
	type VaultNote,
	VaultNotes,
} from "./vaultNotes";

/**
 * TOL-640: the page says how the subscription behind its vault is doing. Once that has ended
 * everybody can still read, and nothing offers to change anything; a renewed one gives it all back
 * without a reload. The front end is the stand-in of shareFront.ts.
 */

const BEFORE = " Before.";
const AFTER = " After.";
const DATE = String.raw`[A-Z][a-z]+ \d{1,2}(?:, \d{4})?`;

test.describe.configure({ mode: "serial" });

const notes = new VaultNotes();
let front: ShareFront;

test.beforeAll(async ({ baseURL }) => {
	front = new ShareFront({
		previewUrl: baseURL ?? "",
		remoteUrl: REMOTE_URL,
		token: COLLAB_TOKEN,
	});
	await front.start();
});

test.afterAll(async () => {
	await front.stop();
});

test.afterEach(async ({ browser, request }) => {
	await closeHostedPages(browser);
	await front.reset();
	await notes.deleteAll(request);
});

function notice(page: Page): Locator {
	return page.getByTestId("web-notice");
}

function readOnlyPill(page: Page): Locator {
	return page.getByTestId("read-only-pill").filter({ visible: true });
}

/** As when somebody has been on another tab. */
async function comeBack(page: Page): Promise<void> {
	await page.evaluate(() => window.dispatchEvent(new Event("focus")));
}

async function openPalette(page: Page): Promise<Locator> {
	const onChrome = test.info().project.name === "chromium";
	await page.keyboard.press(onChrome ? "Control+k" : "Meta+k");
	const search = page.getByPlaceholder("Type a command...");
	await expect(search).toBeVisible();
	return search;
}

/** Reading, and what only changes the look of this page, is all that is offered. */
async function expectNothingToChange(page: Page): Promise<void> {
	await expectReadOnly(page);
	await expect(readOnlyPill(page)).toHaveText("Read-only");
	await expect(page.getByTestId("share-note-button")).toHaveCount(0);
	for (const name of ["Create new note", "Add to favorites"])
		await expect(page.getByRole("button", { name })).toHaveCount(0);

	const search = await openPalette(page);
	const commands = page.locator("[data-command-palette] [data-selected]");
	await search.fill("settings");
	await expect(commands.filter({ hasText: "Open Settings" })).toBeVisible();
	for (const query of ["New Note", "Delete Note", "Archive Note", "Share"]) {
		await search.fill(query);
		await expect(search).toHaveValue(query);
		await expect(commands.filter({ hasText: query })).toHaveCount(0);
	}
	await page.keyboard.press("Escape");
	await expect(search).toBeHidden();
}

test("a trial's last days come with a date and a price, until the notice is put away", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "trial");
	front.setSubscription("trialEnding");
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openNote(page, ownAddress(note), note);
	await expect(notice(page)).toContainText("Your trial ends in 2 days.");
	await expect(notice(page)).toContainText(
		new RegExp(
			`On ${DATE} your card is charged \\$96 for a year of (?:Tolaria )?Cloud\\.`,
			"u",
		),
	);
	await expect(
		notice(page).getByRole("link", { name: "Manage plan" }),
	).toHaveAttribute("href", "/billing");
	await shot(page, testInfo, "trial");

	await notice(page).getByRole("button", { name: "Dismiss" }).click();
	await expect(notice(page)).toHaveCount(0);
	const asked = page.waitForResponse((answer) =>
		answer.url().endsWith("/api/account"),
	);
	await page.reload();
	await expectNoteOpen(page, note);
	await asked;
	await expect(notice(page)).toHaveCount(0);
	await typeAtLine(page, AFTER);
	await expect
		.poll(() => noteContent(request, note), { timeout: OPEN_MS })
		.toContain(`${LINE}${AFTER}`);
});

test("a failed payment leads to the page where the card is changed", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "failed");
	front.setSubscription("failed");
	const page = await hostedPage({
		browser,
		testInfo,
		front,
		user: OWNER,
		// The button sends a form, which the app's service worker has to let through.
		serviceWorkers: "allow",
	});
	await openNote(page, ownAddress(note), note);
	await expect
		.poll(() => page.evaluate(() => !!navigator.serviceWorker?.controller), {
			timeout: OPEN_MS,
		})
		.toBe(true);
	await expect(notice(page)).toContainText(
		new RegExp(
			`Payment failed\\. We’ll try your card again on ${DATE}\\. Without a payment, the vault becomes read-only\\.`,
			"u",
		),
	);
	await expect(readOnlyPill(page)).toHaveCount(0);
	await shot(page, testInfo, "failed");
	await notice(page).getByRole("button", { name: "Update card" }).click();
	await expect(page).toHaveTitle(STRIPE_TITLE);
});

/** The subscription ends while somebody has a note open. The page notices when it connects again. */
async function endWhileOpen(page: Page): Promise<void> {
	front.setSubscription("ended");
	front.dropLiveConnections();
	await expectReadOnly(page);
}

/** Everything is back as soon as somebody looks at the page again. */
async function renewAndWriteOn(
	page: Page,
	readContent: () => Promise<string>,
): Promise<void> {
	front.setSubscription("active");
	await comeBack(page);
	await expect(notice(page)).toHaveCount(0, { timeout: OPEN_MS });
	await expect(page.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"true",
		{ timeout: OPEN_MS },
	);
	await expect(readOnlyPill(page)).toHaveCount(0);
	await expect(page.getByTestId("share-note-button")).toHaveCount(1);
	await typeAtLine(page, AFTER);
	await expect
		.poll(readContent, { timeout: OPEN_MS })
		.toContain(`${LINE}${BEFORE}${AFTER}`);
}

async function openAndWrite(
	page: Page,
	address: string,
	note: VaultNote,
	readContent: () => Promise<string>,
): Promise<void> {
	await openNote(page, address, note);
	await typeAtLine(page, BEFORE);
	await expect
		.poll(readContent, { timeout: OPEN_MS })
		.toContain(`${LINE}${BEFORE}`);
}

test("once it has ended the owner reads and exports, and subscribing again brings everything back", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "ended");
	const readContent = () => noteContent(request, note);
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await openAndWrite(page, ownAddress(note), note, readContent);

	await endWhileOpen(page);
	await expect(notice(page)).toContainText(
		new RegExp(
			`Olive’s vault is read-only, because the subscription ended on ${DATE}\\. It will be deleted on ${DATE}\\.`,
			"u",
		),
	);
	await shot(page, testInfo, "ended-owner");
	await expectNothingToChange(page);
	await expect(
		notice(page).getByRole("link", { name: "Subscribe" }),
	).toHaveAttribute("href", "/billing");
	const download = page.waitForEvent("download");
	await notice(page).getByRole("button", { name: "Export" }).click();
	expect((await download).suggestedFilename()).toBe("tolaria-vault.zip");

	await renewAndWriteOn(page, readContent);
});

test("a member reads who can renew it, and nothing about prices", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "ended-member");
	const readContent = () => noteContent(request, note);
	front.share(GRANTEE, "*", "editor");
	const page = await hostedPage({ browser, testInfo, front, user: GRANTEE });
	await openAndWrite(page, sharedAddress(note), note, readContent);

	await endWhileOpen(page);
	await expect(notice(page)).toHaveText(
		new RegExp(
			`^Olive’s vault is read-only, because its subscription ended\\. Olive Owner can renew it\\. Until ${DATE} you can still read the notes\\.$`,
			"u",
		),
	);
	await expect(notice(page).locator("a, button")).toHaveCount(0);
	await shot(page, testInfo, "ended-member");
	await expectNothingToChange(page);
	await expectSharedRole(page, "Shared by Olive Owner · Read-only");

	front.setSubscription("active");
	await comeBack(page);
	await expect(notice(page)).toHaveCount(0, { timeout: OPEN_MS });
	await typeAtLine(page, AFTER);
	await expect
		.poll(readContent, { timeout: OPEN_MS })
		.toContain(`${LINE}${BEFORE}${AFTER}`);
});

test("people with a single note only see that they can read it", async ({
	browser,
	request,
}, testInfo) => {
	const note = await notes.create(request, testInfo, "ended-guest");
	const [guest = GRANTEE] = GUEST_USERS;
	front.share(guest, note.path, "editor");
	const link = front.openLinkTo(note.path, "editor");
	front.setSubscription("ended");
	const visits: { user: FrontUser | null; address: string }[] = [
		{ user: guest, address: sharedAddress(note) },
		{ user: null, address: link },
	];
	for (const { user, address } of visits) {
		const page = await hostedPage({ browser, testInfo, front, user });
		await openNote(page, address, note);
		await expectReadOnly(page);
		await expectNoteRole(page, "View only");
		await expect(notice(page)).toHaveCount(0);
		await expect(readOnlyPill(page)).toHaveCount(0);
	}
});
