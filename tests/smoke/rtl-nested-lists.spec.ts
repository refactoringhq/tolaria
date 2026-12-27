import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
	createFixtureVaultCopy,
	openFixtureVault,
	removeFixtureVaultCopy,
} from "../helpers/fixtureVault";

const title = "Nested list directions";

for (const [type, marker] of [
	["bulletListItem", "- "],
	["numberedListItem", "1. "],
	["checkListItem", "- [ ] "],
]) {
	test(`${type} indents each level from the reading edge`, async ({ page }) => {
		const vault = createFixtureVaultCopy();
		try {
			const note = [
				"---",
				"type: Note",
				"---",
				"",
				`# ${title}`,
				"",
				"متن فارسی",
				"",
				`${marker}تست`,
				`    ${marker}فرزند`,
				`        ${marker}نوه`,
				"",
				"English text",
				"",
				`${marker}Parent`,
				`    ${marker}Child`,
				`        ${marker}Grandchild`,
				"",
			];
			await writeFile(join(vault, "note", "directions.md"), note.join("\n"));
			await openFixtureVault(page, vault);
			await page
				.getByTestId("note-list-container")
				.getByText(title, { exact: true })
				.click();
			const items = page.locator(`.bn-editor [data-content-type="${type}"]`);
			await expect(items).toHaveCount(6);
			const [rtlRoot, rtlChild, rtlLeaf, ltrRoot, ltrChild, ltrLeaf] =
				await items.evaluateAll((elements) =>
					elements.map((item) => {
						const { left, right } = item.getBoundingClientRect();
						return { left, right };
					}),
				);
			const step = ltrChild.left - ltrRoot.left;
			expect(step).toBeGreaterThan(0);
			expect(ltrLeaf.left - ltrChild.left).toBeCloseTo(step, 1);
			expect(rtlRoot.right - rtlChild.right).toBeCloseTo(step, 1);
			expect(rtlChild.right - rtlLeaf.right).toBeCloseTo(step, 1);
		} finally {
			removeFixtureVaultCopy(vault);
		}
	});
}
