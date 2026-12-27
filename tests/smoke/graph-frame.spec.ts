import { expect, type Page, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

function panelStyles(page: Page) {
	return page.locator(".app__note-list").evaluate((panel) => {
		const frame = getComputedStyle(panel, "::after");
		const header = panel.querySelector(
			":scope > [data-collection-layout] > .flex-col > .border-b",
		);
		if (!header) throw new Error("Missing collection header");
		const divider = getComputedStyle(header);
		return {
			edge: frame.borderTop,
			corner: frame.borderTopLeftRadius,
			divider: divider.borderBottom,
			ends: divider.borderImage,
		};
	});
}

test("Graph frames the header and canvas together like List", async ({
	page,
}) => {
	const vault = createFixtureVaultCopy();
	try {
		await openFixtureVault(page, vault);
		await page
			.getByTestId("sidebar-top-nav")
			.getByText("All Notes", { exact: true })
			.click();
		const list = await panelStyles(page);
		await page.evaluate(() => localStorage.setItem("ff_graph_layout", "true"));
		await page.getByTestId("layout-menu-button").click();
		await page.getByTestId("layout-option-graph").click();
		const graph = page.getByTestId("graph-layout");
		await expect(graph).toBeVisible();
		expect(await panelStyles(page)).toEqual(list);
		const frame = await page.locator(".app__note-list").evaluate((panel) => {
			const style = getComputedStyle(panel, "::after");
			return [
				style.borderRight,
				style.borderBottom,
				style.borderLeft,
				style.borderTopRightRadius,
				style.borderBottomRightRadius,
				style.borderBottomLeftRadius,
			];
		});
		expect(frame).toEqual([
			list.edge,
			list.edge,
			list.edge,
			list.corner,
			list.corner,
			list.corner,
		]);
		expect(
			await graph.evaluate(
				(canvas) => getComputedStyle(canvas, "::after").content,
			),
		).toBe("none");
	} finally {
		removeFixtureVaultCopy(vault);
	}
});
