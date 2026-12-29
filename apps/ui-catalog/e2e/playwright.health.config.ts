import { defineConfig } from "@playwright/test";

export default defineConfig({
	testDir: ".",
	testMatch: ["renderHealth.spec.ts"],
	timeout: 120_000,
	retries: 0,
	workers: 1,
	reporter: [["list"]],
	use: {
		baseURL: "http://127.0.0.1:4181",
		viewport: { width: 1280, height: 800 },
		launchOptions: {
			args: [
				"--use-gl=angle",
				"--use-angle=swiftshader",
				"--enable-webgl",
				"--ignore-gpu-blocklist",
			],
		},
	},
	webServer: {
		command:
			"pnpm --filter @tolaria/ui-catalog exec vite preview --config vite.config.ts --host 127.0.0.1 --port 4181 --strictPort",
		url: "http://127.0.0.1:4181/",
		reuseExistingServer: !process.env.CI,
		timeout: 30_000,
	},
});
