import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { APIRequestContext, Browser } from "@playwright/test";
import { deleteNotes, openAmongOnly, writeNotes } from "./captureVault.ts";
import type { CaptureContext, WebStage } from "./webStage.ts";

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

export async function captureFirstVault(
	stage: WebStage,
	browser: Browser,
	request: APIRequestContext,
	ctx: CaptureContext,
): Promise<void> {
	await writeNotes(request, FIRST_NOTES);
	const page = await openAmongOnly({
		stage,
		browser,
		ctx,
		notes: FIRST_NOTES,
		note: CHECKLIST,
	});
	await stage.snap(page, "onboarding.ready", ctx);
	await page.close();
	await deleteNotes(request, FIRST_NOTES.keys());
}
