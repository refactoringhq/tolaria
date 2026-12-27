import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";

const REPO_ROOT = fileURLToPath(new URL("../../..", import.meta.url));
const WEB_PORT = process.env.UI_CATALOG_WEB_PORT ?? "41770";
const REMOTE_PORT = process.env.UI_CATALOG_REMOTE_PORT ?? "41771";
const BASE_URL = `http://127.0.0.1:${WEB_PORT}`;
export const CATALOG_REMOTE_URL = `http://127.0.0.1:${REMOTE_PORT}`;
export const CATALOG_COLLAB_TOKEN = "ui-catalog-token-0123456789abcdef";
const REMOTE_DIR = join(tmpdir(), `tolaria-ui-catalog-remote-${REMOTE_PORT}`);

export default defineConfig({
	testDir: ".",
	testMatch: /web\.capture\.spec\.ts/,
	outputDir: "../../../test-results/ui-catalog-web",
	timeout: 240_000,
	retries: 0,
	workers: 1,
	use: {
		baseURL: BASE_URL,
		headless: true,
		deviceScaleFactor: 1,
		serviceWorkers: "block",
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
	projects: [
		{
			name: "web-chromium",
			use: {
				browserName: "chromium",
				launchOptions: {
					args: [
						"--use-gl=angle",
						"--use-angle=swiftshader",
						"--enable-webgl",
						"--ignore-gpu-blocklist",
					],
				},
			},
		},
	],
	webServer: [
		{
			command: `rm -rf "${REMOTE_DIR}" && pnpm server:seed "${REMOTE_DIR}/remote.git" 0 && pnpm run server`,
			cwd: REPO_ROOT,
			url: `${CATALOG_REMOTE_URL}/healthz`,
			reuseExistingServer: false,
			timeout: 60_000,
			stdout: "pipe",
			stderr: "pipe",
			env: {
				TOLARIA_SERVER_TOKEN: CATALOG_COLLAB_TOKEN,
				TOLARIA_SERVER_PORT: REMOTE_PORT,
				TOLARIA_SERVER_DATA_DIR: `${REMOTE_DIR}/data`,
				TOLARIA_VAULT_REMOTE_URL: `${REMOTE_DIR}/remote.git`,
				TOLARIA_COLLAB_IDLE_MS: "500",
				TOLARIA_VAULT_FETCH_INTERVAL_MS: "0",
			},
		},
		{
			command: `pnpm preview:web --port ${WEB_PORT}`,
			cwd: REPO_ROOT,
			url: BASE_URL,
			reuseExistingServer: false,
			timeout: 30_000,
			stdout: "pipe",
			stderr: "pipe",
			env: { TOLARIA_REMOTE_URL: CATALOG_REMOTE_URL },
		},
	],
});
