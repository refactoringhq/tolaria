import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const PORT = process.env.UI_CATALOG_DESKTOP_PORT ?? "5271";
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
	testDir: ".",
	testMatch: /desktop\.capture\.spec\.ts/,
	outputDir: "../../../test-results/ui-catalog-desktop",
	timeout: 180_000,
	retries: 0,
	workers: 1,
	use: {
		baseURL: BASE_URL,
		headless: true,
		viewport: { width: 1440, height: 900 },
		deviceScaleFactor: 1,
		storageState: {
			cookies: [],
			origins: [
				{
					origin: BASE_URL,
					localStorage: [
						{ name: "ff_graph_layout", value: "true" },
						{ name: "tolaria:claude-code-onboarding-dismissed", value: "1" },
						{ name: "tolaria_welcome_dismissed", value: "1" },
					],
				},
			],
		},
	},
	projects: [{ name: "desktop-chromium", use: { browserName: "chromium" } }],
	webServer: {
		command: `pnpm dev --host 127.0.0.1 --port ${PORT}`,
		cwd: REPO_ROOT,
		url: BASE_URL,
		reuseExistingServer: false,
		timeout: 60_000,
		stdout: "pipe",
		stderr: "pipe",
	},
});
