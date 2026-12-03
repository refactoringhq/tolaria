import { expect, type Page, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";
import { sendShortcut } from "./helpers";

let tempVaultDir: string;

function isReactUpdateLoop(message: string): boolean {
	return (
		message.includes("Maximum update depth") ||
		message.includes("React error #185") ||
		message.includes("#185")
	);
}

function collectReactUpdateLoopErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", (error) => {
		if (isReactUpdateLoop(error.message)) errors.push(error.message);
	});
	page.on("console", (message) => {
		if (message.type() === "error" && isReactUpdateLoop(message.text())) {
			errors.push(message.text());
		}
	});
	return errors;
}

async function openNote(page: Page, title: string) {
	await page
		.getByTestId("note-list-container")
		.getByText(title, { exact: true })
		.click();
	await expect(
		page.getByRole("heading", { name: title, level: 1 }),
	).toBeVisible({ timeout: 5_000 });
}

async function openPropertiesPanel(page: Page) {
	const openProperties = page.getByRole("button", {
		name: "Open the properties panel",
	});
	if (await openProperties.count()) await openProperties.click();
	await expect(page.getByRole("heading", { name: "History" })).toBeVisible({
		timeout: 5_000,
	});
}

async function focusHeadingEnd(page: Page, titlePattern: RegExp | string) {
	const heading = page.getByRole("heading", { name: titlePattern, level: 1 });
	await expect(heading).toBeVisible({ timeout: 5_000 });
	await heading.click();
	await page.keyboard.press("End");
}

test.beforeEach(async ({ page }, testInfo) => {
	testInfo.setTimeout(60_000);
	tempVaultDir = createFixtureVaultCopy();
	await openFixtureVault(page, tempVaultDir);
	await page.setViewportSize({ width: 1180, height: 760 });
});

test.afterEach(() => {
	removeFixtureVaultCopy(tempVaultDir);
});

test("opening note history then editing and saving the same note stays stable @smoke", async ({
	page,
}) => {
	const errors = collectReactUpdateLoopErrors(page);
	const titleSuffix = ` History Loop ${Date.now()}`;
	const updatedTitle = `Alpha Project${titleSuffix}`;

	await openNote(page, "Alpha Project");
	await openPropertiesPanel(page);

	const historyCommit = page.getByRole("button", {
		name: /a1b2c3d.*Update alpha-project with latest changes/i,
	});
	await historyCommit.click();
	await expect(
		page.getByRole("button", { name: "Return to the editor" }),
	).toBeVisible();
	await expect(
		page.getByText("Updated paragraph at commit a1b2c3d"),
	).toBeVisible({ timeout: 5_000 });

	await page.getByRole("button", { name: "Return to the editor" }).click();
	await focusHeadingEnd(page, "Alpha Project");
	await page.keyboard.type(titleSuffix);
	await sendShortcut(page, "s", ["Control"]);

	await expect(
		page.getByRole("heading", { name: updatedTitle, level: 1 }),
	).toBeVisible({ timeout: 5_000 });
	expect(errors).toEqual([]);
});

// TOL-405: both history entry points must open diff mode at any zoom level.
const COMMIT_DIFF_ZOOM_LEVELS = [100, 125];

async function setBrowserZoom(page: Page, percent: number) {
	await page.evaluate((level) => {
		document.documentElement.style.setProperty("zoom", `${level}%`);
		window.dispatchEvent(new Event("laputa-zoom-change"));
	}, percent);
}

async function stubVaultHistoryForAlphaProject(page: Page) {
	await page.evaluate(() => {
		const handlers = window.__mockHandlers;
		if (!handlers) throw new Error("Git mocks were not installed");
		handlers.get_vault_pulse = () => [
			{
				hash: "f00dbab1e0001234",
				shortHash: "f00dbab",
				message: "Rewrite alpha project overview",
				date: Math.floor(Date.now() / 1000) - 3600,
				githubUrl: null,
				files: [
					{
						path: "project/alpha-project.md",
						status: "modified",
						title: "Alpha Project",
					},
				],
				added: 0,
				modified: 1,
				deleted: 0,
			},
		];
	});
}

for (const zoom of COMMIT_DIFF_ZOOM_LEVELS) {
	test(`clicking a past commit in the properties history opens that commit diff at ${zoom}% zoom @smoke`, async ({
		page,
	}) => {
		await setBrowserZoom(page, zoom);
		await openNote(page, "Alpha Project");
		await openPropertiesPanel(page);
		const commit = page.getByRole("button", {
			name: /e4f5g6h.*Add new section to alpha-project/i,
		});
		await expect(commit).toBeVisible();
		await commit.click();
		await expect(
			page.getByRole("button", { name: "Return to the editor" }),
		).toBeVisible();
		await expect(
			page.getByText("Updated paragraph at commit e4f5g6h"),
		).toBeVisible();
	});

	test(`clicking a note in a History section commit opens that commit diff at ${zoom}% zoom @smoke`, async ({
		page,
	}) => {
		await stubVaultHistoryForAlphaProject(page);

		await page.getByTestId("sidebar-sync").click();
		await page
			.getByTestId("sidebar-sync-menu")
			.getByRole("menuitem", { name: "View history" })
			.click();
		await expect(page.getByTestId("pulse-header")).toBeVisible();
		// Zoom once the History section is open: the clicks under test are below.
		await setBrowserZoom(page, zoom);

		await page.getByText("Rewrite alpha project overview").click();
		await page
			.getByRole("button", { name: "Alpha Project", exact: true })
			.click();

		await expect(
			page.getByRole("button", { name: "Return to the editor" }),
		).toBeVisible();
		await expect(
			page.getByText("Updated paragraph at commit f00dbab"),
		).toBeVisible();
		await expect(page.getByText("alpha-project.md").first()).toBeVisible();
	});
}
