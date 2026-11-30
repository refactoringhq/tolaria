import { expect, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

let tempVaultDir: string;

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

	await sidebar.getByRole("button", { name: "Unpin view" }).click();
	await expect(sidebar.getByTestId("pinned-view-slot")).toHaveCount(0);
	await expect(
		sidebar.getByText("Project View", { exact: true }),
	).toBeVisible();
});
