import { test } from "@playwright/test";
import { type CatalogViewport, VIEWPORT_SPECS } from "../scenarios/schema.ts";
import { FragmentWriter } from "./captureHelpers.ts";

const VIEWPORTS: readonly CatalogViewport[] = ["desktop", "phone"];

test("captures Tolaria public website pages", async ({ browser }) => {
	const writer = new FragmentWriter({
		runner: "web-site",
		platform: "web",
		source: "web-site",
		buildLabel: "Tolaria Public Site (VitePress + Landing)",
	});
	await writer.loadExisting();

	const pages: readonly { key: string; path: string }[] = [
		{ key: "site.landing", path: "/" },
		{ key: "site.privacy", path: "/privacy.html" },
	];

	for (const viewport of VIEWPORTS) {
		const spec = VIEWPORT_SPECS[viewport];
		const context = await browser.newContext({
			viewport: { width: spec.width, height: spec.height },
			reducedMotion: "reduce",
		});
		const page = await context.newPage();
		for (const item of pages) {
			await page.goto(item.path, { waitUntil: "networkidle" });
			await writer.recordScreenshot({
				page,
				screenKey: item.key,
				viewport,
				theme: "light",
			});
		}
		await context.close();
	}
});
