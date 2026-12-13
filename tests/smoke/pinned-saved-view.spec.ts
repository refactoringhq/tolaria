import { expect, type Page, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

let tempVaultDir: string;

function readPinnedRowLayout(element: Element) {
	const labelRect = element
		.querySelector("span.min-w-0")
		?.getBoundingClientRect();
	const rowRect = element.getBoundingClientRect();
	return {
		row: {
			x: rowRect.x,
			y: rowRect.y,
			width: rowRect.width,
			height: rowRect.height,
		},
		label: { x: labelRect?.x, y: labelRect?.y },
	};
}

function readElementRect(element: Element) {
	const rect = element.getBoundingClientRect();
	return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

async function assertPinnedRowAlignmentAtZoom(page: Page, zoom: number) {
	await page.evaluate((value) => {
		document.documentElement.style.zoom = `${value}%`;
	}, zoom);
	await page.mouse.move(0, 0);
	const row = page.locator(
		"[data-testid='pinned-view-slot'] > button:first-child",
	);
	const pinIcon = row.locator('[aria-hidden="true"]');
	const unpinButton = page.getByRole("button", { name: "Unpin view" });
	const atRest = await row.evaluate(readPinnedRowLayout);
	const pinRect = await pinIcon.evaluate(readElementRect);
	await row.hover();
	const xRect = await unpinButton.evaluate(readElementRect);
	const afterHover = await row.evaluate(readPinnedRowLayout);
	const pinCenterX = pinRect.x + pinRect.width / 2;
	const pinCenterY = pinRect.y + pinRect.height / 2;
	const xCenterX = xRect.x + xRect.width / 2;
	const xCenterY = xRect.y + xRect.height / 2;
	expect(Math.abs(pinCenterX - xCenterX)).toBeLessThanOrEqual(1);
	expect(Math.abs(pinCenterY - xCenterY)).toBeLessThanOrEqual(1);
	expect(afterHover).toEqual(atRest);
}

async function installProjectViewMock(page: Page) {
	await page.addInitScript(() => {
		const views = [
			{
				filename: "Project View.md",
				definition: {
					name: "Project View",
					icon: null,
					color: null,
					sort: null,
					filters: { all: [{ field: "type", op: "equals", value: "Project" }] },
				},
			},
		];
		const descriptor = Object.getOwnPropertyDescriptor(
			window,
			"__mockHandlers",
		);
		let ref =
			descriptor?.get?.call(window) ??
			(
				window as Window & {
					__mockHandlers?: Record<string, (args?: unknown) => unknown>;
				}
			).__mockHandlers;
		const apply = (
			handlers: Record<string, (args?: unknown) => unknown> | null | undefined,
		) => {
			if (handlers) handlers.list_views = () => structuredClone(views);
			return handlers;
		};
		Object.defineProperty(window, "__mockHandlers", {
			configurable: true,
			get: () => apply(descriptor?.get?.call(window) ?? ref) ?? ref,
			set: (value) => {
				if (descriptor?.set) descriptor.set.call(window, value);
				ref =
					apply(
						value as Record<string, (args?: unknown) => unknown> | undefined,
					) ?? null;
			},
		});
	});
}

test.beforeEach(async ({ page }, testInfo) => {
	testInfo.setTimeout(90_000);
	tempVaultDir = createFixtureVaultCopy();
	await openFixtureVault(page, tempVaultDir);
});

test.afterEach(() => {
	removeFixtureVaultCopy(tempVaultDir);
});

test("@smoke a pinned saved view moves to the header slot and can be unpinned", async ({
	page,
}) => {
	await installProjectViewMock(page);
	await page.reload();
	const sidebar = page.locator(".app__sidebar");

	const view = sidebar.getByText("Project View", { exact: true }).first();
	await expect(view).toBeVisible();
	await view.click({ button: "right" });
	await page
		.getByTestId("sidebar-view-context-menu")
		.getByRole("button", { name: "Pin view" })
		.click();

	await expect(sidebar.getByTestId("pinned-view-slot")).toContainText(
		"Project View",
	);
	await expect(sidebar.getByText("Project View", { exact: true })).toHaveCount(
		1,
	);
	await expect(
		sidebar.getByRole("button", { name: "Unpin view" }),
	).toBeAttached();

	const unpinButton = sidebar.getByRole("button", { name: "Unpin view" });
	for (const zoom of [100, 110]) {
		await assertPinnedRowAlignmentAtZoom(page, zoom);
	}

	await unpinButton.click();
	await expect(sidebar.getByTestId("pinned-view-slot")).toHaveCount(0);
	await expect(
		sidebar.getByText("Project View", { exact: true }),
	).toBeVisible();
});
