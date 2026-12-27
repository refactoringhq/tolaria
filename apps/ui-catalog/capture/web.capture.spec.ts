import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	expect,
	type Page,
	test,
} from "@playwright/test";
import {
	GRANTEE,
	GUEST_USERS,
	OWNER,
	ShareFront,
	USER_COOKIE,
} from "../../web/tests/shareFront.ts";
import { showSidebar } from "../../web/tests/sidebar.ts";
import {
	type CatalogTheme,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../scenarios/schema.ts";
import { applyThemeOnPage, FragmentWriter } from "./captureHelpers.ts";
import {
	CATALOG_COLLAB_TOKEN,
	CATALOG_REMOTE_URL,
} from "./playwright.web.config.ts";

const AUTH = { authorization: `Bearer ${CATALOG_COLLAB_TOKEN}` };
const PLACEHOLDER_TOKEN = "via-share-front";
const OPEN_MS = 15_000;
const THEMES: readonly CatalogTheme[] = ["light", "dark"];
const VIEWPORTS: readonly CatalogViewport[] = ["desktop", "tablet", "phone"];

const WEB_LAYOUTS = [
	{ option: "kanban", key: "web.collections.kanban", surface: "kanban-board" },
	{
		option: "calendar",
		key: "web.collections.calendar",
		surface: "calendar-board",
	},
	{ option: "graph", key: "web.collections.graph", surface: "graph-layout" },
] as const;

interface SeededNote {
	path: string;
	title: string;
}

interface CaptureContext {
	viewport: CatalogViewport;
	theme: CatalogTheme;
}

test.describe.configure({ mode: "serial", retries: 0 });

let front: ShareFront;
let writer: FragmentWriter;
const contexts: BrowserContext[] = [];

test.beforeAll(async ({ baseURL }) => {
	front = new ShareFront({
		previewUrl: baseURL ?? "",
		remoteUrl: CATALOG_REMOTE_URL,
		token: CATALOG_COLLAB_TOKEN,
	});
	await front.start();
	writer = new FragmentWriter({
		runner: "web-app",
		platform: "web",
		source: "web-app",
		buildLabel: "Tolaria Web (Static Bundle + Remote Server)",
	});
	await writer.loadExisting();
});

test.afterAll(async () => {
	await front.stop();
});

test.afterEach(async () => {
	for (const ctx of contexts.splice(0)) await ctx.close();
	await front.reset();
});

async function createSeededNote(
	request: APIRequestContext,
	slug: string,
	title: string,
): Promise<SeededNote> {
	const path = `catalog/${slug}.md`;
	const existing = await request.get(`${CATALOG_REMOTE_URL}/v1/files/${path}`, {
		headers: AUTH,
	});
	if (existing.status() === 200) return { path, title };
	const res = await request.put(`${CATALOG_REMOTE_URL}/v1/files/${path}`, {
		headers: { ...AUTH, "if-none-match": "*" },
		data: `---\ntype: Note\nstatus: Active\n---\n# ${title}\n\nShared architecture roadmap for the Q1 release.\n`,
	});
	expect(res.status()).toBe(201);
	return { path, title };
}

async function openActorPage(params: {
	browser: Browser;
	userId: string | null;
	viewport: CatalogViewport;
	theme: CatalogTheme;
}): Promise<Page> {
	const spec = VIEWPORT_SPECS[params.viewport];
	const context = await params.browser.newContext({
		baseURL: front.origin,
		viewport: { width: spec.width, height: spec.height },
		hasTouch: params.viewport !== "desktop",
		isMobile: params.viewport === "phone",
		colorScheme: params.theme,
		reducedMotion: "reduce",
		serviceWorkers: "block",
	});
	contexts.push(context);
	const url = new URL(front.origin);
	if (params.userId) {
		await context.addCookies([
			{
				name: USER_COOKIE,
				value: params.userId,
				domain: url.hostname,
				path: "/",
			},
		]);
	}
	const token =
		params.userId === OWNER.userId ? CATALOG_COLLAB_TOKEN : PLACEHOLDER_TOKEN;
	await context.addInitScript(
		({ credential, mode }) => {
			window.localStorage.setItem("tolaria-theme", mode);
			window.localStorage.setItem("ff_graph_layout", "true");
			window.localStorage.setItem(
				"tolaria:claude-code-onboarding-dismissed",
				"1",
			);
			window.localStorage.setItem("tolaria_welcome_dismissed", "1");
			window.TOLARIA_REMOTE_URL = window.location.origin;
			window.TOLARIA_REMOTE_TOKEN = credential;
		},
		{ credential: token, mode: params.theme },
	);
	return context.newPage();
}

async function waitForNoteHeading(page: Page, title: string): Promise<void> {
	await expect(page.locator(".bn-editor h1").first()).toContainText(title, {
		timeout: OPEN_MS,
	});
}

async function chooseSelectOption(
	page: Page,
	triggerTestId: string,
	optionName: string,
): Promise<void> {
	await page.getByTestId(triggerTestId).click();
	await page.getByRole("option", { name: optionName, exact: true }).click();
}

async function snap(
	page: Page,
	screenKey: string,
	ctx: CaptureContext,
): Promise<void> {
	await writer.recordScreenshot({
		page,
		screenKey,
		viewport: ctx.viewport,
		theme: ctx.theme,
	});
}

async function captureChromePopovers(
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await showSidebar(page);
	await page.getByTestId("status-vault-trigger").click();
	await expect(page.getByTestId("vault-menu-popover")).toBeVisible();
	await snap(page, "vault.menu", ctx);
	await page.keyboard.press("Escape");

	if (ctx.viewport === "tablet") return;

	const syncTrigger = page
		.getByTestId("status-sync-pill")
		.filter({ visible: true })
		.first();
	if (await syncTrigger.isVisible().catch(() => false)) {
		await syncTrigger.click();
		await page
			.getByTestId("sync-description")
			.waitFor({ state: "visible", timeout: 4000 })
			.catch(() => undefined);
		await snap(page, "web.workspace.sync-popover", ctx);
		await page.keyboard.press("Escape");
	}
	const settingsBtn = page.getByTestId("status-settings");
	if (await settingsBtn.isVisible().catch(() => false)) {
		await settingsBtn.click();
		await page
			.getByTestId("settings-panel")
			.waitFor({ state: "visible", timeout: 5000 })
			.catch(() => undefined);
		await snap(page, "web.settings.capabilities", ctx);
		await page.keyboard.press("Escape");
	}
}

async function clickIfPresent(
	locator: ReturnType<Page["locator"]>,
): Promise<boolean> {
	const shown = await locator
		.first()
		.isVisible()
		.catch(() => false);
	if (!shown) return false;
	await locator.first().click();
	return true;
}

async function captureSingleWebLayout(
	page: Page,
	item: (typeof WEB_LAYOUTS)[number],
	ctx: CaptureContext,
): Promise<void> {
	const menuBtn = page.getByTestId("layout-menu-button");
	if (!(await clickIfPresent(menuBtn))) return;
	const option = page.getByTestId(`layout-option-${item.option}`);
	if (!(await clickIfPresent(option))) {
		await page.keyboard.press("Escape");
		return;
	}
	const surface = page.getByTestId(item.surface);
	const shown = await surface.isVisible().catch(() => false);
	if (item.option === "calendar" && !shown) {
		await clickIfPresent(
			page.getByRole("button", { name: "Show by created date" }),
		);
	}
	await surface
		.waitFor({ state: "visible", timeout: 8000 })
		.catch(() => undefined);
	if (item.option === "graph") {
		await clickIfPresent(page.getByTestId("graph-zoom-fit"));
		await page.waitForTimeout(450);
	}
	await snap(page, item.key, ctx);
}

async function captureWebCollectionLayouts(
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	await page.goto("/", { waitUntil: "load" });
	await expect(page.getByTestId("note-list-container")).toBeVisible({
		timeout: OPEN_MS,
	});
	await applyThemeOnPage(page, ctx.theme);
	await snap(page, "web.collections.list", ctx);
	const hasLayoutBtn = await page
		.getByTestId("layout-menu-button")
		.isVisible()
		.catch(() => false);
	if (!hasLayoutBtn) return;
	for (const item of WEB_LAYOUTS) {
		await captureSingleWebLayout(page, item, ctx);
	}
	if (await clickIfPresent(page.getByTestId("layout-menu-button"))) {
		await clickIfPresent(page.getByTestId("layout-option-list"));
	}
}

async function captureOverflowModal(params: {
	page: Page;
	menuItem: ReturnType<Page["locator"]>;
	targetTestId: string;
	screenKey: string;
	ctx: CaptureContext;
}): Promise<void> {
	const { page, menuItem, targetTestId, screenKey, ctx } = params;
	await page.getByTestId("breadcrumb-overflow-menu-trigger").click();
	if (!(await clickIfPresent(menuItem))) return;
	await page
		.getByTestId(targetTestId)
		.waitFor({ state: "visible", timeout: 5000 })
		.catch(() => undefined);
	await snap(page, screenKey, ctx);
	await page.keyboard.press("Escape");
}

async function captureNoteOverflowActions(
	page: Page,
	ctx: CaptureContext,
): Promise<void> {
	if (ctx.viewport === "tablet") return;
	const hasOverflow = await page
		.getByTestId("breadcrumb-overflow-menu-trigger")
		.isVisible()
		.catch(() => false);
	if (!hasOverflow) return;

	await captureOverflowModal({
		page,
		menuItem: page.getByTestId("note-history-menu-item"),
		targetTestId: "note-history-drawer",
		screenKey: "web.history.drawer",
		ctx,
	});
	await captureOverflowModal({
		page,
		menuItem: page.getByRole("menuitem", { name: /Delete/i }),
		targetTestId: "confirm-delete-dialog",
		screenKey: "delete.confirm",
		ctx,
	});
}

async function captureWebWorkspaceAndLayouts(
	browser: Browser,
	request: APIRequestContext,
	theme: CatalogTheme,
): Promise<void> {
	const note = await createSeededNote(request, "roadmap", "Product Roadmap");
	for (const viewport of VIEWPORTS) {
		const ctx: CaptureContext = { viewport, theme };
		const page = await openActorPage({
			browser,
			userId: OWNER.userId,
			viewport,
			theme,
		});
		await page.goto(`/?note=${encodeURIComponent(note.path)}`, {
			waitUntil: "load",
		});
		await waitForNoteHeading(page, note.title);
		await applyThemeOnPage(page, theme);

		await snap(page, "web.workspace.frame", ctx);
		await snap(page, "onboarding.ready", ctx);
		if (viewport !== "tablet") await snap(page, "login.return-to-note", ctx);

		await captureNoteOverflowActions(page, ctx);
		await captureWebCollectionLayouts(page, ctx);
		await captureChromePopovers(page, ctx);
	}
}

async function capturePublicLinkJourney(params: {
	browser: Browser;
	ownerPage: Page;
	note: SeededNote;
	linkUrl: string;
	ctx: CaptureContext;
}): Promise<void> {
	const { browser, ownerPage, note, linkUrl, ctx } = params;
	const visitorPage = await openActorPage({
		browser,
		userId: null,
		viewport: ctx.viewport,
		theme: ctx.theme,
	});
	await visitorPage.goto(new URL(linkUrl).pathname, { waitUntil: "load" });
	await waitForNoteHeading(visitorPage, note.title);
	await applyThemeOnPage(visitorPage, ctx.theme);
	await snap(visitorPage, "sharing.link-edit", ctx);

	await chooseSelectOption(ownerPage, "share-link-role", "Can view");
	await expect(visitorPage.locator(".bn-editor")).toHaveAttribute(
		"contenteditable",
		"false",
		{ timeout: 5000 },
	);
	await snap(visitorPage, "sharing.link-view", ctx);

	const overflow = visitorPage.getByTestId("breadcrumb-overflow-menu-trigger");
	if (await overflow.isVisible().catch(() => false)) {
		await overflow.click();
		const hist = visitorPage.getByTestId("note-history-menu-item");
		if (await hist.isVisible().catch(() => false)) {
			await hist.click();
			await visitorPage
				.getByTestId("note-history-drawer")
				.waitFor({ state: "visible", timeout: 5000 })
				.catch(() => undefined);
			await snap(visitorPage, "sharing.viewer-history", ctx);
			await visitorPage.keyboard.press("Escape");
		}
	}

	await chooseSelectOption(ownerPage, "share-link-role", "No access");
	await expect(visitorPage.getByTestId("access-revoked-dialog")).toBeVisible({
		timeout: OPEN_MS,
	});
	await snap(visitorPage, "sharing.link-revoked-live", ctx);
}

async function captureSeatAndCapStates(
	ownerPage: Page,
	note: SeededNote,
	ctx: CaptureContext,
): Promise<void> {
	await front.reset();
	front.seedGuests(GUEST_USERS.slice(0, 5), note.path);
	await ownerPage.goto(`/?note=${encodeURIComponent(note.path)}`, {
		waitUntil: "load",
	});
	await waitForNoteHeading(ownerPage, note.title);
	await ownerPage.getByTestId("share-note-button").click();
	await expect(ownerPage.getByTestId("share-dialog")).toBeVisible();
	await ownerPage.getByTestId("share-invitee").fill(GUEST_USERS[5].email);
	await ownerPage.getByTestId("share-invite").click();
	await expect(ownerPage.getByTestId("share-error")).toBeVisible();
	await snap(ownerPage, "invite.guest-cap", ctx);

	await chooseSelectOption(ownerPage, "share-scope", "Entire vault");
	await ownerPage.getByTestId("share-invitee").fill(`@${GRANTEE.github}`);
	await ownerPage.getByTestId("share-invite").click();
	await expect(ownerPage.getByTestId("share-seat-confirmation")).toBeVisible();
	await snap(ownerPage, "invite.vault-member", ctx);
}

async function captureSharingAndInvitationFlows(
	browser: Browser,
	request: APIRequestContext,
	theme: CatalogTheme,
): Promise<void> {
	const ctx: CaptureContext = { viewport: "desktop", theme };
	const note = await createSeededNote(
		request,
		`shared-spec-${theme}`,
		"Launch Checklist",
	);
	const ownerPage = await openActorPage({
		browser,
		userId: OWNER.userId,
		viewport: "desktop",
		theme,
	});
	await ownerPage.goto(`/?note=${encodeURIComponent(note.path)}`, {
		waitUntil: "load",
	});
	await waitForNoteHeading(ownerPage, note.title);
	await applyThemeOnPage(ownerPage, theme);

	await ownerPage.getByTestId("share-note-button").click();
	await expect(ownerPage.getByTestId("share-dialog")).toBeVisible();
	await ownerPage.getByTestId("share-invitee").fill(GRANTEE.email);
	await snap(ownerPage, "invite.compose", ctx);

	await ownerPage.getByTestId("share-invite").click();
	await expect(ownerPage.getByTestId("share-success")).toBeVisible();
	await snap(ownerPage, "invite.sent", ctx);

	await chooseSelectOption(ownerPage, "share-link-role", "Can edit");
	const linkUrl = await ownerPage.getByTestId("share-link-url").inputValue();
	await snap(ownerPage, "sharing.enable-link", ctx);

	const guestPage = await openActorPage({
		browser,
		userId: GRANTEE.userId,
		viewport: "desktop",
		theme,
	});
	await guestPage.goto(`/vaults/v_e2e/?note=${encodeURIComponent(note.path)}`, {
		waitUntil: "load",
	});
	await waitForNoteHeading(guestPage, note.title);
	await applyThemeOnPage(guestPage, theme);
	await snap(guestPage, "sharing.received", ctx);
	await snap(guestPage, "invite.first-visit", ctx);

	await capturePublicLinkJourney({ browser, ownerPage, note, linkUrl, ctx });
	await captureSeatAndCapStates(ownerPage, note, ctx);
}

for (const theme of THEMES) {
	test(`captures Tolaria Web workspace and responsive layouts (${theme})`, async ({
		browser,
		request,
	}) => {
		await captureWebWorkspaceAndLayouts(browser, request, theme);
	});

	test(`captures Tolaria Web sharing and invitation flows (${theme})`, async ({
		browser,
		request,
	}) => {
		await captureSharingAndInvitationFlows(browser, request, theme);
	});
}
