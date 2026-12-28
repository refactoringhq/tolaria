import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";
import {
	type FrontUser,
	OWNER,
	ShareFront,
	USER_COOKIE,
} from "../../web/tests/shareFront.ts";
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

/** What the captures of Tolaria Web share: the hosted front, the people's windows and the notes. */

const AUTH = { authorization: `Bearer ${CATALOG_COLLAB_TOKEN}` };
const PLACEHOLDER_TOKEN = "via-share-front";
export const OPEN_MS = 15_000;
const SIZES = new Map(
	Object.values(VIEWPORT_SPECS).map(({ id, width, height }) => [
		id,
		{ width, height },
	]),
);

export interface SeededNote {
	path: string;
	title: string;
}

export interface CaptureContext {
	viewport: CatalogViewport;
	theme: CatalogTheme;
}

interface Actor {
	browser: Browser;
	/** Whoever is logged in, or null for someone without a session. */
	user: FrontUser | null;
	ctx: CaptureContext;
}

export async function createSeededNote(
	request: APIRequestContext,
	slug: string,
	title: string,
): Promise<SeededNote> {
	const path = `catalog/${slug}.md`;
	const url = `${CATALOG_REMOTE_URL}/v1/files/${path}`;
	const existing = await request.get(url, { headers: AUTH });
	if (existing.status() === 200) return { path, title };
	const res = await request.put(url, {
		headers: { ...AUTH, "if-none-match": "*" },
		data: `---\ntype: Note\nstatus: Active\n---\n# ${title}\n\nShared architecture roadmap for the Q1 release.\n`,
	});
	expect(res.status()).toBe(201);
	return { path, title };
}

/**
 * Takes back a note that a capture opened, so that the others find the vault as it was. Its
 * `lastWords` have to be in the file by then: a change still on its way would bring the note back.
 */
export async function deleteSeededNote(
	request: APIRequestContext,
	{ path }: SeededNote,
	lastWords: string,
): Promise<void> {
	const url = `${CATALOG_REMOTE_URL}/v1/files/${path}`;
	const read = () => request.get(url, { headers: AUTH });
	await expect
		.poll(async () => (await read()).text(), { timeout: OPEN_MS })
		.toContain(lastWords);
	const { etag = "" } = (await read()).headers();
	const res = await request.delete(url, {
		headers: { ...AUTH, "if-match": etag },
	});
	expect(res.ok()).toBe(true);
}

/** The note in its owner's vault. */
export function ownAddress({ path }: SeededNote): string {
	return `/?note=${encodeURIComponent(path)}`;
}

/** The note for whoever it is shared with. */
export function sharedAddress({ path }: SeededNote): string {
	return `/vaults/v_e2e/?note=${encodeURIComponent(path)}`;
}

export async function waitForNoteHeading(
	page: Page,
	{ title }: SeededNote,
): Promise<void> {
	await expect(page.locator(".bn-editor h1").first()).toContainText(title, {
		timeout: OPEN_MS,
	});
}

export async function chooseSelectOption(
	page: Page,
	triggerTestId: string,
	optionName: string,
): Promise<void> {
	await page.getByTestId(triggerTestId).click();
	await page.getByRole("option", { name: optionName, exact: true }).click();
}

export async function clickIfPresent(locator: Locator): Promise<boolean> {
	const shown = await locator
		.first()
		.isVisible()
		.catch(() => false);
	if (!shown) return false;
	await locator.first().click();
	return true;
}

/** Runs the hosted front and keeps the windows of a test, which `clear` closes again. */
export class WebStage {
	readonly front: ShareFront;
	private readonly contexts: BrowserContext[] = [];
	private readonly writer = new FragmentWriter({
		runner: "web-app",
		platform: "web",
		source: "web-app",
		buildLabel: "Tolaria Web (Static Bundle + Remote Server)",
	});

	constructor(previewUrl: string) {
		this.front = new ShareFront({
			previewUrl,
			remoteUrl: CATALOG_REMOTE_URL,
			token: CATALOG_COLLAB_TOKEN,
		});
	}

	async start(): Promise<void> {
		await this.front.start();
		await this.writer.loadExisting();
	}

	async stop(): Promise<void> {
		await this.front.stop();
	}

	async clear(): Promise<void> {
		for (const context of this.contexts.splice(0)) await context.close();
		await this.front.reset();
	}

	/** A window of the hosted version for one person, with the settings its front puts into the page. */
	async openActorPage({ browser, user, ctx }: Actor): Promise<Page> {
		const context = await browser.newContext({
			baseURL: this.front.origin,
			viewport: SIZES.get(ctx.viewport),
			hasTouch: ctx.viewport !== "desktop",
			isMobile: ctx.viewport === "phone",
			colorScheme: ctx.theme,
			reducedMotion: "reduce",
			serviceWorkers: "block",
		});
		this.contexts.push(context);
		if (user)
			await context.addCookies([
				{ name: USER_COOKIE, value: user.userId, url: this.front.origin },
			]);
		await context.addInitScript(
			({ credential, mode }) => {
				const kept = {
					"tolaria-theme": mode,
					ff_graph_layout: "true",
					"tolaria:claude-code-onboarding-dismissed": "1",
					tolaria_welcome_dismissed: "1",
				};
				for (const [key, value] of Object.entries(kept))
					window.localStorage.setItem(key, value);
				Object.assign(window, {
					TOLARIA_HOSTED: true,
					TOLARIA_REMOTE_URL: window.location.origin,
					TOLARIA_REMOTE_TOKEN: credential,
				});
			},
			{
				credential: user === OWNER ? CATALOG_COLLAB_TOKEN : PLACEHOLDER_TOKEN,
				mode: ctx.theme,
			},
		);
		return context.newPage();
	}

	/** The same window, already on `note` at `address`. */
	async openNote(
		actor: Actor,
		address: string,
		note: SeededNote,
	): Promise<Page> {
		const page = await this.openActorPage(actor);
		await page.goto(address, { waitUntil: "load" });
		await waitForNoteHeading(page, note);
		await applyThemeOnPage(page, actor.ctx.theme);
		return page;
	}

	/** Takes the connection away until the next `clear`: the server is out of reach and the device says so. */
	async goOffline(page: Page): Promise<void> {
		this.front.disconnect();
		await page.context().setOffline(true);
	}

	async snap(
		page: Page,
		screenKey: string,
		{ viewport, theme }: CaptureContext,
	): Promise<void> {
		await this.writer.recordScreenshot({ page, screenKey, viewport, theme });
	}
}
