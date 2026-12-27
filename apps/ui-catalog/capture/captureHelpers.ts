import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import {
	type CaptureFragment,
	type CaptureFragmentEntry,
	type CaptureSource,
	type CatalogPlatform,
	type CatalogTheme,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../scenarios/schema.ts";

export const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
export const CATALOG_ROOT = fileURLToPath(new URL("..", import.meta.url));

export function currentGitSha(cwd = REPO_ROOT): string {
	try {
		return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
			cwd,
			encoding: "utf8",
		}).trim();
	} catch {
		return "local";
	}
}

export interface FragmentWriterOptions {
	runner: string;
	platform: CatalogPlatform;
	source: CaptureSource;
	outputDir?: string;
	commitSha?: string;
	cloudCommitSha?: string;
	webLockSha?: string;
	buildLabel?: string;
}

export class FragmentWriter {
	readonly fragmentDir: string;
	private readonly options: FragmentWriterOptions;
	private readonly entries = new Map<string, CaptureFragmentEntry>();

	constructor(options: FragmentWriterOptions) {
		this.options = options;
		this.fragmentDir =
			options.outputDir ?? join(CATALOG_ROOT, "data/fragments", options.runner);
	}

	async loadExisting(): Promise<void> {
		try {
			const raw = await readFile(
				join(this.fragmentDir, "fragment.json"),
				"utf8",
			);
			const parsed = JSON.parse(raw) as CaptureFragment;
			for (const entry of parsed.captures) {
				this.entries.set(entryKey(entry), entry);
			}
		} catch {
			// Fresh fragment run.
		}
	}

	async recordScreenshot(params: {
		page: Page;
		screenKey: string;
		viewport: CatalogViewport;
		theme: CatalogTheme;
		source?: CaptureSource;
		fullPage?: boolean;
	}): Promise<void> {
		const {
			page,
			screenKey,
			viewport,
			theme,
			source = this.options.source,
			fullPage = false,
		} = params;
		const slug = screenKey.replace(/[^a-zA-Z0-9._-]+/gu, "-");
		const relativeImagePath = join(
			"images",
			`${slug}__${viewport}__${theme}.png`,
		);
		const absPath = join(this.fragmentDir, relativeImagePath);
		await mkdir(dirname(absPath), { recursive: true });
		await page.evaluate(() => document.fonts.ready).catch(() => undefined);
		await page.waitForTimeout(180);
		await page.screenshot({
			path: absPath,
			fullPage,
			animations: "disabled",
		});

		const size = page.viewportSize() ?? VIEWPORT_SPECS[viewport];
		const entry: CaptureFragmentEntry = {
			screenKey,
			platform: this.options.platform,
			viewport,
			theme,
			source,
			relativeImagePath,
			width: size.width,
			height: size.height,
			capturedAt: new Date().toISOString(),
		};
		this.entries.set(entryKey(entry), entry);
		await this.flush();
	}

	async flush(): Promise<void> {
		await mkdir(this.fragmentDir, { recursive: true });
		const fragment: CaptureFragment = {
			schemaVersion: 1,
			runner: this.options.runner,
			platform: this.options.platform,
			source: this.options.source,
			generatedAt: new Date().toISOString(),
			commitSha: this.options.commitSha ?? currentGitSha(),
			cloudCommitSha: this.options.cloudCommitSha,
			webLockSha: this.options.webLockSha,
			buildLabel: this.options.buildLabel,
			captures: [...this.entries.values()],
		};
		await writeFile(
			join(this.fragmentDir, "fragment.json"),
			`${JSON.stringify(fragment, null, 2)}\n`,
			"utf8",
		);
	}
}

function entryKey(
	entry: Pick<CaptureFragmentEntry, "screenKey" | "viewport" | "theme">,
): string {
	return `${entry.screenKey}::${entry.viewport}::${entry.theme}`;
}

export async function applyThemeOnPage(
	page: Page,
	theme: CatalogTheme,
): Promise<void> {
	await page.emulateMedia({
		colorScheme: theme,
		reducedMotion: "reduce",
	});
	await page.evaluate((mode) => {
		window.localStorage.setItem("tolaria-theme", mode);
		document.documentElement.setAttribute("data-theme", mode);
		document.documentElement.setAttribute("data-theme-mode", mode);
		document.documentElement.classList.toggle("dark", mode === "dark");
	}, theme);
	await page.waitForTimeout(150);
}
