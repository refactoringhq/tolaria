import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const SITE_PORT = process.env.UI_CATALOG_SITE_PORT ?? "41775";
const BASE_URL = `http://127.0.0.1:${SITE_PORT}`;

export default defineConfig({
	testDir: ".",
	testMatch: /site\.capture\.spec\.ts/,
	outputDir: "../../../test-results/ui-catalog-site",
	timeout: 60_000,
	retries: 0,
	workers: 1,
	use: {
		baseURL: BASE_URL,
		headless: true,
		deviceScaleFactor: 1,
	},
	projects: [{ name: "site-chromium", use: { browserName: "chromium" } }],
	webServer: {
		command: `node apps/ui-catalog/capture/serveStaticDir.mjs ${SITE_PORT} site/landing/dist site/.vitepress/dist`,
		cwd: REPO_ROOT,
		url: `${BASE_URL}/privacy.html`,
		reuseExistingServer: false,
		timeout: 30_000,
		stdout: "pipe",
		stderr: "pipe",
	},
});
