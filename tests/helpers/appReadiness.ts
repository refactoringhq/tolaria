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
/** Leaves the fixture time to report the boot state before its own timeout. */
const BOOT_REPORT_MARGIN_MS = 15_000;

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

/** The startup marks and the screen so far, for a boot that never got ready. */
async function bootState(page: Page): Promise<string> {
	return page.evaluate(() => {
		const marks = performance
			.getEntriesByType("mark")
			.map((mark) => `${mark.name}@${Math.round(mark.startTime)}`);
		const screen = document.body.innerText.replace(/\s+/g, " ").slice(0, 300);
		return `marks: ${marks.join(" ")}; screen: ${screen}`;
	});
}

/** Waits until the app reports that the shell is interactive and the editor is loaded. */
export async function waitForAppReady(page: Page): Promise<void> {
	try {
		await page.waitForFunction(
			(marks) =>
				marks.every((mark) => performance.getEntriesByName(mark).length > 0),
			APP_READY_MARKS,
			{ polling: 100, timeout: APP_BOOT_TIMEOUT_MS - BOOT_REPORT_MARGIN_MS },
		);
	} catch (error) {
		throw new Error(`App never got ready (${await bootState(page)})`, {
			cause: error,
		});
	}
}

/**
 * Waits until the caret is in the open note's title, where the app puts it once a new note
 * opened. Keys pressed before that, a frame on an idle machine and longer on a loaded one,
 * would land outside the title (TOL-575).
 */
export async function waitForCaretInTitle(page: Page): Promise<void> {
	const title = page
		.locator('.bn-editor [data-content-type="heading"]')
		.first();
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

/** Boots the app on a throwaway copy of the fixture vault and hands it to the test. */
async function withBootedFixtureVault(
	page: Page,
	provide: (app: FixtureVaultApp) => Promise<void>,
): Promise<void> {
	const vaultPath = createFixtureVaultCopy();
	try {
		await openFixtureVaultTauri(page, vaultPath);
		await waitForAppReady(page);
		await provide({ page, vaultPath });
	} finally {
		removeFixtureVaultCopy(vaultPath);
	}
}

/**
 * The app on the small fixture vault, booted until it reports ready. Not the default browser
 * mock: its 9,000 generated notes keep a loaded runner's renderer busy for tens of seconds
 * after boot, which is not what app-wide checks such as the palettes are for (TOL-575).
 */
export const appTest = base.extend({
	page: [
		async ({ page }, provide) => {
			await withBootedFixtureVault(page, ({ page: booted }) => provide(booted));
		},
		{ timeout: APP_BOOT_TIMEOUT_MS },
	],
});

/** The app on a throwaway copy of the fixture vault, with the vault's path for disk checks. */
export const fixtureVaultTest = base.extend<{ vaultApp: FixtureVaultApp }>({
	vaultApp: [
		async ({ page }, provide) => {
			await withBootedFixtureVault(page, provide);
		},
		{ timeout: APP_BOOT_TIMEOUT_MS },
	],
});
