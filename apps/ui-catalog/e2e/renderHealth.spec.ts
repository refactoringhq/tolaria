import { expect, type Page, test } from "@playwright/test";
import { LIVE_SCENARIO_MOUNTS } from "../scenarios/liveMounts.ts";
import { COMPONENT_CATALOG } from "../src/sandbox/componentCatalog.ts";

interface HealthCollector {
	pageErrors: string[];
	consoleErrors: string[];
	failedRequests: string[];
	detach: () => void;
}

function attachHealthListeners(page: Page): HealthCollector {
	const pageErrors: string[] = [];
	const consoleErrors: string[] = [];
	const failedRequests: string[] = [];

	const onPageError = (err: Error) => pageErrors.push(err.message);
	const onConsole = (msg: { type: () => string; text: () => string }) => {
		if (msg.type() === "error") consoleErrors.push(msg.text());
	};
	const onResponse = (res: { status: () => number; url: () => string }) => {
		if (res.status() >= 400) {
			failedRequests.push(`${res.status()} ${res.url()}`);
		}
	};

	page.on("pageerror", onPageError);
	page.on("console", onConsole);
	page.on("response", onResponse);

	return {
		pageErrors,
		consoleErrors,
		failedRequests,
		detach: () => {
			page.off("pageerror", onPageError);
			page.off("console", onConsole);
			page.off("response", onResponse);
		},
	};
}

async function assertCleanSandboxMount(
	page: Page,
	url: string,
	label: string,
): Promise<void> {
	const collector = attachHealthListeners(page);
	try {
		await page.goto(url, { waitUntil: "domcontentloaded" });
		await expect(page.getByTestId("sandbox-stage")).toBeVisible({
			timeout: 15_000,
		});
		await expect(page.getByTestId("sandbox-error")).toHaveCount(0);
		await expect(page.getByTestId("sandbox-missing")).toHaveCount(0);
		await page.waitForTimeout(120);

		const box = await page.getByTestId("sandbox-stage").boundingBox();
		expect(box?.height ?? 0, `${label} rendered empty height`).toBeGreaterThan(
			20,
		);
		expect(collector.pageErrors, `${label} uncaught page errors`).toEqual([]);
		expect(collector.consoleErrors, `${label} console errors`).toEqual([]);
		expect(collector.failedRequests, `${label} failed HTTP requests`).toEqual(
			[],
		);
	} finally {
		collector.detach();
	}
}

test("main catalog shell loads Desktop, Web, Components, and Recent cleanly", async ({
	page,
}) => {
	const collector = attachHealthListeners(page);
	try {
		await page.goto("/", { waitUntil: "networkidle" });
		await expect(page.getByTestId("live-stage-iframe")).toBeVisible({
			timeout: 15_000,
		});
		await page.getByTestId("platform-tab-web").click();
		await expect(page.getByTestId("live-stage-iframe")).toBeVisible();
		await page.getByTestId("view-tab-components").click();
		await expect(page.getByTestId("live-stage-iframe")).toBeVisible();
		await page.getByTestId("view-tab-changes").click();
		expect(collector.pageErrors).toEqual([]);
		expect(collector.consoleErrors).toEqual([]);
		expect(collector.failedRequests).toEqual([]);
	} finally {
		collector.detach();
	}
});

test("every component-mounted Desktop and Web scenario renders without runtime errors", async ({
	page,
}) => {
	const componentKeys = Object.entries(LIVE_SCENARIO_MOUNTS)
		.filter(([, spec]) => spec.mountKind === "component")
		.map(([key]) => key);

	for (const key of componentKeys) {
		await assertCleanSandboxMount(
			page,
			`/sandbox.html?scenario=${encodeURIComponent(key)}&theme=light`,
			`scenario:${key}`,
		);
	}
});

test("every Components workbench story renders cleanly in light and dark", async ({
	page,
}) => {
	for (const meta of COMPONENT_CATALOG) {
		await assertCleanSandboxMount(
			page,
			`/sandbox.html?component=${encodeURIComponent(meta.id)}&theme=light`,
			`component:${meta.id}:light`,
		);
	}
	await assertCleanSandboxMount(
		page,
		"/sandbox.html?component=tokens.colors&theme=dark",
		"component:tokens.colors:dark",
	);

	// Regression guard: ensure Tailwind v4 @source compiles utility classes from repo src/
	await page.goto("/sandbox.html?component=ui.button&theme=light", {
		waitUntil: "domcontentloaded",
	});
	const primaryBtnBg = await page
		.locator("button")
		.first()
		.evaluate((el) => getComputedStyle(el).backgroundColor);
	expect(primaryBtnBg).not.toBe("rgba(0, 0, 0, 0)");

	await page.goto("/sandbox.html?scenario=sharing.enable-link&theme=light", {
		waitUntil: "domcontentloaded",
	});
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible({ timeout: 10_000 });
	const dialogBox = await dialog.boundingBox();
	expect(dialogBox?.width ?? 0).toBeGreaterThan(300);
	expect(dialogBox?.height ?? 0).toBeGreaterThan(200);
});

test("real Desktop and Web app-shell scenarios boot cleanly inside the sandbox", async ({
	page,
}) => {
	const appShellSamples = [
		"desktop.workspace.default",
		"desktop.collections.kanban",
		"web.workspace.frame",
		"sharing.received",
		"sharing.link-view",
		"onboarding.ready",
	];
	for (const key of appShellSamples) {
		await assertCleanSandboxMount(
			page,
			`/sandbox.html?scenario=${encodeURIComponent(key)}&theme=light`,
			`app-shell:${key}`,
		);
		await expect(page.locator(".app, [data-testid='shared-start']").first()).toBeVisible({
			timeout: 15_000,
		});
	}
});

test("sanitized Cloud HTML documents and built Site pages load cleanly when present", async ({
	page,
	request,
}) => {
	const res = await request.get("/catalog-data/catalog.json");
	expect(res.ok()).toBe(true);
	const manifest = (await res.json()) as {
		screens: {
			scenario: { key: string };
			cloudHtml?: { light: string; dark: string };
			siteRoute?: string;
		}[];
	};
	const cloudSample = manifest.screens.find((s) => s.cloudHtml)?.cloudHtml;
	const siteSamples = manifest.screens
		.map((s) => s.siteRoute)
		.filter((route): route is string => Boolean(route));

	for (const url of [cloudSample?.light, cloudSample?.dark, ...siteSamples]) {
		if (!url) continue;
		const collector = attachHealthListeners(page);
		try {
			await page.goto(`/${url}`, { waitUntil: "networkidle" });
			expect(collector.pageErrors, `${url} page errors`).toEqual([]);
			expect(collector.consoleErrors, `${url} console errors`).toEqual([]);
			expect(collector.failedRequests, `${url} failed requests`).toEqual([]);
		} finally {
			collector.detach();
		}
	}
});
