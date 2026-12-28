import { test } from "@playwright/test";
import { hostedPagesOn } from "../../../site/hosted/switch.ts";
import {
	type CatalogTheme,
	type CatalogViewport,
	VIEWPORT_SPECS,
} from "../scenarios/schema.ts";
import { FragmentWriter } from "./captureHelpers.ts";

const VIEWPORTS: readonly CatalogViewport[] = ["desktop", "phone"];
const THEMES: readonly CatalogTheme[] = ["light", "dark"];

interface SitePage {
	key: string;
	path: string;
	themes: readonly CatalogTheme[];
	fullPage?: boolean;
}

const PUBLIC_PAGES: readonly SitePage[] = [
	{ key: "site.landing", path: "/", themes: ["light"] },
	{ key: "site.privacy", path: "/privacy.html", themes: ["light"] },
];

const HOSTED_PAGES: readonly SitePage[] = [
	["site.pricing", "/pricing.html"],
	["site.terms", "/terms.html"],
	["site.hosted-privacy", "/hosted-privacy.html"],
].map(([key, path]) => ({ key, path, themes: THEMES, fullPage: true }));

test("captures Tolaria public website pages", async ({ browser }) => {
	const writer = new FragmentWriter({
		runner: "web-site",
		platform: "web",
		source: "web-site",
		buildLabel: "Tolaria Public Site (VitePress + Landing)",
	});
	await writer.loadExisting();

	const pages = [...PUBLIC_PAGES, ...(hostedPagesOn ? HOSTED_PAGES : [])];

	for (const viewport of VIEWPORTS) {
		for (const theme of THEMES) {
			const spec = VIEWPORT_SPECS[viewport];
			const context = await browser.newContext({
				viewport: { width: spec.width, height: spec.height },
				colorScheme: theme,
				reducedMotion: "reduce",
			});
			const page = await context.newPage();
			for (const item of pages.filter(({ themes }) => themes.includes(theme))) {
				await page.goto(item.path, { waitUntil: "networkidle" });
				await writer.recordScreenshot({
					page,
					screenKey: item.key,
					viewport,
					theme,
					fullPage: item.fullPage,
				});
			}
			await context.close();
		}
	}
});
