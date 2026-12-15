import { test as base, expect, type Page } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVaultTauri,
	removeFixtureVaultCopy,
} from "./fixtureVault";

/** Startup marks the app sets (src/lib/startupPerformance.ts) once it can take input. */
const APP_READY_MARKS = [
	"tolaria:app_interactive",
	"tolaria:editor_module_loaded",
];
/**
 * A hang guard for booting the dev build, not a wait: booting ends as soon as the app sets
 * its ready marks. On a loaded runner, evaluating the unbundled module graph can take longer
 * than a whole test (17-60 s measured with a busy loop on every core, past 120 s when other
 * jobs pile on), so booting runs in a fixture with this budget of its own and the test's
 * timeout covers only the behavior it checks (TOL-575).
 */
const APP_BOOT_TIMEOUT_MS = 240_000;

interface FixtureVaultApp {
	page: Page;
	vaultPath: string;
}

interface SavedHeadingArgs {
	page: Page;
	vaultPath: string;
	/** The note's file name in the vault root, e.g. once an untitled note took its H1's name. */
	fileName: string;
	heading: string;
}

/** Waits until the app reports that the shell is interactive and the editor is loaded. */
export async function waitForAppReady(page: Page): Promise<void> {
	await page.waitForFunction(
		(marks) =>
			marks.every((mark) => performance.getEntriesByName(mark).length > 0),
		APP_READY_MARKS,
		{ polling: 100, timeout: 0 },
	);
}

/**
 * Waits until the caret is in the open note's title, where the app puts it once a new note
 * opened. Keys pressed before that, a frame on an idle machine and longer on a loaded one,
 * would land outside the title (TOL-575).
 */
export async function waitForCaretInTitle(page: Page): Promise<void> {
	const title = page.locator('.bn-editor [data-content-type="heading"]').first();
	await expect(async () => {
		const caretInTitle = await title.evaluate((element) =>
			element.contains(window.getSelection()?.anchorNode ?? null),
		);
		expect(caretInTitle).toBe(true);
	}).toPass({ intervals: [100, 250] });
}

/** Reads the note through the dev server's vault API, the backend the app saves through. */
async function savedNoteContent({
	page,
	vaultPath,
	fileName,
}: SavedHeadingArgs): Promise<string> {
	const notePath = `${vaultPath}/${fileName}`;
	const response = await page.request.get(
		`/api/vault/content?path=${encodeURIComponent(notePath)}`,
	);
	if (!response.ok()) return "";
	const { content } = (await response.json()) as { content: string };
	return content;
}

/**
 * Waits until the named note in the vault on disk has this H1: the app saved the note under
 * that name. Retries until the test's own timeout, so a slow save on a loaded runner is
 * waited for, not guessed.
 */
export async function waitForSavedHeading(
	args: SavedHeadingArgs,
): Promise<void> {
	const line = `# ${args.heading}`;
	await expect(async () => {
		const lines = (await savedNoteContent(args)).split(/\r?\n/);
		expect(lines).toContain(line);
	}).toPass({ intervals: [100, 250] });
}

/** The app opened at `/` with the default mock vault, booted until it reports ready. */
export const appTest = base.extend({
	page: [
		async ({ page }, provide) => {
			await page.goto("/", { waitUntil: "domcontentloaded" });
			await waitForAppReady(page);
			await provide(page);
		},
		{ timeout: APP_BOOT_TIMEOUT_MS },
	],
});

/** The app opened on a throwaway copy of the fixture vault, booted until it reports ready. */
export const fixtureVaultTest = base.extend<{ vaultApp: FixtureVaultApp }>({
	vaultApp: [
		async ({ page }, provide) => {
			const vaultPath = createFixtureVaultCopy();
			try {
				await openFixtureVaultTauri(page, vaultPath);
				await waitForAppReady(page);
				await provide({ page, vaultPath });
			} finally {
				removeFixtureVaultCopy(vaultPath);
			}
		},
		{ timeout: APP_BOOT_TIMEOUT_MS },
	],
});
