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
	type SeededNote,
	type WebStage,
	waitForNoteHeading,
} from "./webStage.ts";

/** All captures share one vault: what one of them writes into it, shows alone, and takes back. */

/** What each note says, by its path. */
export type NoteTexts = ReadonlyMap<string, string>;

const AUTH = { authorization: `Bearer ${CATALOG_COLLAB_TOKEN}` };
const LISTS = /\/v1\/(?:entries|files|deleted)(?:\?.*)?$/u;

export async function writeNotes(
	request: APIRequestContext,
	notes: NoteTexts,
): Promise<void> {
	for (const [path, data] of notes) {
		const url = `${CATALOG_REMOTE_URL}/v1/files/${path}`;
		const headers = { ...AUTH, "if-none-match": "*" };
		const response = await request.put(url, { headers, data });
		expect(response.status()).toBe(201);
	}
}

/** As the owner, or at the address of a shared vault as the person whose `request` it is. */
export async function deleteNotes(
	request: APIRequestContext,
	paths: Iterable<string>,
	vault: string = CATALOG_REMOTE_URL,
): Promise<void> {
	for (const path of paths) {
		const url = `${vault}/v1/files/${path}`;
		const { etag = "" } = (await request.get(url, { headers: AUTH })).headers();
		const headers = { ...AUTH, "if-match": etag };
		const response = await request.delete(url, { headers });
		expect(response.ok()).toBe(true);
	}
}

/** Lists of changes also carry bare paths, which stay. */
function isListOfNotes(value: unknown): value is { path: string }[] {
	return (
		Array.isArray(value) &&
		value.every((item) => typeof item === "object" && "path" in item)
	);
}

/** This page is told of nothing but `notes`. */
async function showOnly(page: Page, notes: NoteTexts): Promise<void> {
	await page.route(LISTS, async (route) => {
		const response = await route.fetch();
		// "Nothing changed" has no body.
		if (!response.ok()) return route.fulfill({ response });
		const answer = Object.entries(await response.json()).map(
			([name, value]) => [
				name,
				isListOfNotes(value)
					? value.filter(({ path }) => notes.has(path))
					: value,
			],
		);
		await route.fulfill({ response, json: Object.fromEntries(answer) });
	});
}

interface OwnersPage {
	stage: WebStage;
	browser: Browser;
	ctx: CaptureContext;
	/** All that is in the vault as far as this page knows. */
	notes: NoteTexts;
	/** The one that is open. */
	note: SeededNote;
}

export async function openAmongOnly({
	stage,
	browser,
	ctx,
	notes,
	note,
}: OwnersPage): Promise<Page> {
	const page = await stage.openActorPage({ browser, user: OWNER, ctx });
	await showOnly(page, notes);
	await page.goto(ownAddress(note), { waitUntil: "load" });
	await waitForNoteHeading(page, note);
	await applyThemeOnPage(page, ctx.theme);
	return page;
}
