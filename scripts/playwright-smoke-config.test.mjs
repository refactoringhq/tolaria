import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Corepack uses the repository pnpm version", async () => {
	const packageJson = JSON.parse(
		await readFile(new URL("../package.json", import.meta.url), "utf8"),
	);

	assert.equal(packageJson.packageManager, "pnpm@10.33.0");
});

test("smoke tests start their own server outside CI by default", async () => {
	delete process.env.CI;
	delete process.env.PLAYWRIGHT_REUSE_SERVER;

	const { default: config } = await import(
		"../playwright.smoke.config.ts?default-server-test"
	);

	assert.equal(config.webServer.reuseExistingServer, false);
	assert.notEqual(new URL(config.use.baseURL).port, "41741");
});
