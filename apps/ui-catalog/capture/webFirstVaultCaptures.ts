import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
	type APIRequestContext,
	type Browser,
	expect,
	type Page,
} from "@playwright/test";
import { OWNER } from "../../web/tests/shareFront.ts";
import { applyThemeOnPage } from "./captureHelpers.ts";
import {
	CATALOG_COLLAB_TOKEN,
	CATALOG_REMOTE_URL,
} from "./playwright.web.config.ts";
import {
	type CaptureContext,
	ownAddress,
	type WebStage,
	waitForNoteHeading,
} from "./webStage.ts";

/**
 * A new vault on Tolaria Web (TOL-641): it opens on a checklist, next to the three notes that the
 * checklist leads to. The hosted service writes these notes; `first-vault/` has the same ones.
 */

const FOLDER = fileURLToPath(new URL("first-vault/", import.meta.url));
const FIRST_NOTES = new Map(
	readdirSync(FOLDER).map((path) => [
		path,
		readFileSync(new URL(path, `file://${FOLDER}`), "utf8"),
	]),
);
const CHECKLIST = {
	path: "get-familiar-with-tolaria.md",
	title: "Get familiar with Tolaria",
};
const AUTH = { authorization: `Bearer ${CATALOG_COLLAB_TOKEN}` };

function fileUrl(path: string): string {
	return `${CATALOG_REMOTE_URL}/v1/files/${path}`;
}

async function writeFirstNotes(request: APIRequestContext): Promise<void> {
	for (const [path, data] of FIRST_NOTES) {
		const headers = { ...AUTH, "if-none-match": "*" };
		const response = await request.put(fileUrl(path), { headers, data });
		expect(response.status()).toBe(201);
	}
}

async function deleteFirstNotes(request: APIRequestContext): Promise<void> {
	for (const path of FIRST_NOTES.keys()) {
		const { etag = "" } = (
			await request.get(fileUrl(path), { headers: AUTH })
		).headers();
		const headers = { ...AUTH, "if-match": etag };
		const response = await request.delete(fileUrl(path), { headers });
		expect(response.ok()).toBe(true);
	}
}

/** The captures share one vault: this page is told of nothing but the new vault's notes. */
async function showOnlyFirstNotes(page: Page): Promise<void> {
	await page.route("**/v1/entries*", async (route) => {
		const response = await route.fetch();
		const listing = response.ok()
			? ((await response.json()) as { entries?: { path: string }[] })
			: {};
		// "Nothing changed" and lists of changes carry no entries.
		if (!listing.entries) return route.fulfill({ response });
		const entries = listing.entries.filter(({ path }) => FIRST_NOTES.has(path));
		await route.fulfill({ response, json: { ...listing, entries } });
	});
}

export async function captureFirstVault(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	await writeFirstNotes(request);
	const page = await stage.openActorPage({ browser, user: OWNER, ctx });
	await showOnlyFirstNotes(page);
	await page.goto(ownAddress(CHECKLIST), { waitUntil: "load" });
	await waitForNoteHeading(page, CHECKLIST);
	await applyThemeOnPage(page, ctx.theme);
	await stage.snap(page, "onboarding.ready", ctx);
	await page.close();
	await deleteFirstNotes(request);
}
