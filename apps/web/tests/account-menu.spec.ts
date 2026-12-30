import {
	type APIRequestContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import { COLLAB_TOKEN, REMOTE_URL } from "../playwright.config";
import { closeHostedPages, hostedPage } from "./hostedPage";
import {
	configurePage,
	editor,
	noteList,
	openNote,
	queuedEdits,
	setDeviceOnline,
	showNoteList,
} from "./offlineSession";
import { type FrontUser, GRANTEE, OWNER, ShareFront } from "./shareFront";
import { ACCOUNT_COOKIE, OWNER_NAME, VAULT_NAME } from "./shareFrontAccounts";
import { expectSharedRole, openVaultMenu, showSidebar } from "./sidebar";

/**
 * TOL-634: on the hosted version a round button with the person's initials leads to their
 * account, billing and log-out. It comes first in the row at the bottom of the sidebar. The vault
 * has a name of its own, which its owner can change, and its menu has what the web can do. The
 * front end is the stand-in of shareFront.ts.
 */

const READY_MS = 15_000;

test.describe.configure({ mode: "serial" });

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

test.afterEach(async ({ browser }) => {
	await closeHostedPages(browser);
	await front.reset();
});

function accountButton(page: Page) {
	return page.getByTestId("account-button").filter({ visible: true });
}

/** The app of `user` at `address`, up to the point where it knows who that is. */
async function openApp(
	visit: Omit<Parameters<typeof hostedPage>[0], "front">,
	address = "/",
): Promise<Page> {
	const page = await hostedPage({ ...visit, front });
	await page.goto(address, { waitUntil: "load" });
	await expect(noteList(page)).toBeVisible({ timeout: READY_MS });
	return page;
}

async function openAccountMenu(page: Page) {
	await showSidebar(page);
	await accountButton(page).click();
	const menu = page.getByTestId("account-menu");
	await expect(menu).toBeVisible();
	return menu;
}

function cookieOf(page: Page, name: string): Promise<string | undefined> {
	return page
		.context()
		.cookies(front.origin)
		.then((cookies) => cookies.find((cookie) => cookie.name === name)?.value);
}

/** Deletes what reached the server under `title`, so the other specs find the vault as it was. */
async function deleteNotesTitled(request: APIRequestContext, title: string) {
	const headers = { authorization: `Bearer ${COLLAB_TOKEN}` };
	const entries = await request.get(`${REMOTE_URL}/v1/entries`, { headers });
	const body = (await entries.json()) as {
		entries: { path: string; title: string }[];
	};
	for (const { path } of body.entries.filter(
		(entry) => entry.title === title,
	)) {
		const url = `${REMOTE_URL}/v1/files/${path}`;
		const { etag } = (await request.get(url, { headers })).headers();
		await request.delete(url, { headers: { ...headers, "if-match": etag } });
	}
}

/** A new note that only this device has: the front is out of reach and the device says so. */
async function createUnsentNote(page: Page, title: string): Promise<void> {
	// The editor loads with the first note that is opened, so not without a connection.
	await openNote(page, "Welcome");
	await expect(editor(page)).toBeVisible({ timeout: READY_MS });
	await showNoteList(page);
	front.disconnect();
	await setDeviceOnline(page, false);
	await page.getByRole("button", { name: "Create new note" }).first().click();
	const heading = editor(page).locator("h1").first();
	await heading.click({ timeout: READY_MS });
	await page.keyboard.type(title);
	await expect
		.poll(async () => (await queuedEdits(page)).map((edit) => edit.content))
		.toEqual([expect.stringContaining(title)]);
	await showNoteList(page);
}

test("the account menu says who is logged in and leads to their account and plan", async ({
	browser,
}, testInfo) => {
	const page = await openApp({ browser, testInfo, user: OWNER });
	await showSidebar(page);
	await expect(accountButton(page)).toHaveText("OO", { timeout: READY_MS });
	await expect(
		page.getByTestId("sidebar-utilities").getByRole("button").first(),
	).toHaveAttribute("data-testid", "account-button");

	const menu = await openAccountMenu(page);
	await expect(menu).toContainText(OWNER_NAME);
	await expect(menu).toContainText(OWNER.email);
	await expect(menu.getByTestId("account-menu-billing")).toHaveText(
		/^BillingTrial ends \w+ \d+$/u,
	);
	await expect(menu.getByTestId("account-menu-docs")).toBeVisible();
	await testInfo.attach("account-menu", {
		body: await page.screenshot(),
		contentType: "image/png",
	});
	await menu.getByTestId("account-menu-billing").click();
	await page.waitForURL(/\/billing$/u);

	await page.goto("/", { waitUntil: "load" });
	await (await openAccountMenu(page))
		.getByTestId("account-menu-account")
		.click();
	await page.waitForURL(/\/account$/u);
});

/** What a browser that can install the site hands the page; asking it leaves a mark on the page. */
async function offerInstall(page: Page): Promise<void> {
	await page.evaluate(() => {
		const offer = new Event("beforeinstallprompt", { cancelable: true });
		const prompt = async () => {
			document.documentElement.dataset.installAsked = "yes";
		};
		const userChoice = Promise.resolve({ outcome: "accepted" });
		window.dispatchEvent(Object.assign(offer, { prompt, userChoice }));
	});
}

test("the account menu installs Tolaria, or says how on an iPhone and iPad", async ({
	browser,
}, testInfo) => {
	const page = await openApp({ browser, testInfo, user: OWNER });
	const menu = await openAccountMenu(page);
	const hint = menu.getByTestId("account-menu-install-hint");
	const install = menu.getByTestId("account-menu-install");
	if (/^(?:iphone|ipad)/u.test(testInfo.project.name)) {
		await expect(hint).toHaveText(
			"Install appTap Share, then “Add to Home Screen”.",
		);
		await testInfo.attach("install-hint", {
			body: await page.screenshot(),
			contentType: "image/png",
		});
		return;
	}
	await expect(menu.getByTestId("account-menu-docs")).toBeVisible();
	await expect(hint).toHaveCount(0);
	await expect(install).toHaveCount(0);

	await offerInstall(page);
	await expect(install).toHaveText("Install app");
	await testInfo.attach("install-row", {
		body: await page.screenshot(),
		contentType: "image/png",
	});
	await install.click();
	await expect(page.locator("html")).toHaveAttribute(
		"data-install-asked",
		"yes",
	);
	await expect(menu).toBeHidden();
	await openAccountMenu(page);
	await expect(install).toHaveCount(0);
});

test("without a session the app leads to the log-in page and back", async ({
	browser,
}, testInfo) => {
	const page = await hostedPage({ browser, testInfo, front, user: null });
	await page.goto("/", { waitUntil: "load" });
	await page.waitForURL(/\/login\?next=%2F/u, { timeout: READY_MS });
	await page.getByRole("link", { name: OWNER.email }).click();
	await showSidebar(page);
	await expect(accountButton(page)).toHaveText("OO", { timeout: READY_MS });
});

test("logging out warns about changes only this device has, and takes them off it", async ({
	browser,
	request,
}, testInfo) => {
	const title = `Unsent ${testInfo.project.name} ${Date.now()}`;
	const page = await hostedPage({ browser, testInfo, front, user: OWNER });
	await configurePage(page, true);
	await page.goto("/", { waitUntil: "load" });
	await expect
		.poll(() => cookieOf(page, ACCOUNT_COOKIE), { timeout: READY_MS })
		.toBe(OWNER.userId);
	await createUnsentNote(page, title);

	await (await openAccountMenu(page))
		.getByTestId("account-menu-log-out")
		.click();
	const question = page.getByTestId("log-out-dialog");
	await expect(question).toContainText("Log out and lose changes?");
	await expect(question).toContainText(
		"1 change is saved only on this device. Logging out deletes it.",
	);
	await testInfo.attach("log-out-with-an-unsent-change", {
		body: await page.screenshot(),
		contentType: "image/png",
	});

	// Out of reach the session can't be ended: the person stays logged in, and nothing is lost.
	await question.getByTestId("log-out-confirm").click();
	await expect(question).toContainText("You’re still logged in");
	expect(await queuedEdits(page)).toHaveLength(1);

	front.reconnect();
	await question.getByTestId("log-out-confirm").click();
	await page.waitForURL(/\/login$/u, { timeout: READY_MS });
	expect(await queuedEdits(page)).toEqual([]);
	expect(await cookieOf(page, ACCOUNT_COOKIE)).toBe("none");
	await deleteNotesTitled(request, title);
});

async function vaultNameIn(page: Page, name: string): Promise<void> {
	await showSidebar(page);
	await expect(page.getByTestId("status-vault-trigger")).toHaveText(name, {
		timeout: READY_MS,
	});
}

test("the owner names the vault, and everyone who can open it sees that name", async ({
	browser,
}, testInfo) => {
	const name = "Workshop notes";
	const members: FrontUser[] = [GRANTEE];
	front.seedGuests(members, "*");
	const page = await openApp({ browser, testInfo, user: OWNER });
	await vaultNameIn(page, VAULT_NAME);

	const menu = await openVaultMenu(page);
	await expect(menu.getByTestId("vault-menu-current")).toHaveText(
		`${VAULT_NAME}Tolaria Cloud`,
	);
	await testInfo.attach("vault-menu", {
		body: await page.screenshot(),
		contentType: "image/png",
	});
	await menu.getByTestId("vault-menu-rename").click();
	const field = page.getByTestId("rename-vault-name");
	await expect(field).toHaveValue(VAULT_NAME);
	await field.fill(name);
	await page.getByTestId("rename-vault-submit").click();
	await expect(page.getByTestId("rename-vault-dialog")).toHaveCount(0);
	await vaultNameIn(page, name);

	const member = await openApp(
		{ browser, testInfo, user: GRANTEE },
		"/vaults/v_e2e/",
	);
	await vaultNameIn(member, name);
	await expectSharedRole(member, `Shared by ${OWNER_NAME} · Can view`);
	await expect(page.locator("body")).not.toContainText("demo-vault");
	await expect(member.locator("body")).not.toContainText("demo-vault");
	const memberMenu = await openVaultMenu(member);
	await expect(memberMenu.getByTestId("vault-menu-rename")).toHaveCount(0);
});

test("the vault menu saves the vault as a .zip", async ({
	browser,
}, testInfo) => {
	const page = await openApp({ browser, testInfo, user: OWNER });
	const menu = await openVaultMenu(page);
	const download = page.waitForEvent("download");
	await menu.getByTestId("vault-menu-export").click();
	expect((await download).suggestedFilename()).toBe("tolaria-vault.zip");
	await expect(page.getByText("Your .zip is on its way.")).toBeVisible();
});
