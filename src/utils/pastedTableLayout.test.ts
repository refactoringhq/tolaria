import { describe, expect, it } from "vitest";
import { normalizePastedTableLayout } from "./pastedTableLayout";

type CellSpec = { text: string; colspan?: number; rowspan?: number };

function buildTable(rows: CellSpec[][]): HTMLTableElement {
	const table = document.createElement("table");
	const body = table.createTBody();
	for (const cells of rows) {
		const row = body.insertRow();
		for (const { text, colspan, rowspan } of cells) {
			const cell = row.insertCell();
			cell.textContent = text;
			if (colspan !== undefined) cell.colSpan = colspan;
			if (rowspan !== undefined) cell.rowSpan = rowspan;
		}
	}
	return table;
}

function describeRows(table: HTMLTableElement): string[][] {
	return Array.from(table.rows).map((row) =>
		Array.from(row.cells).map(
			(cell) => `${cell.textContent ?? ""}:${cell.colSpan}x${cell.rowSpan}`,
		),
	);
}

describe("normalizePastedTableLayout", () => {
	it("resets spans BlockNote cannot size to 1 before laying out", () => {
		const table = buildTable([
			[
				{ text: "Zero", rowspan: 0 },
				{ text: "Huge", rowspan: 5000 },
			],
			[{ text: "C" }, { text: "D" }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual([
			["Zero:1x1", "Huge:1x1"],
			["C:1x1", "D:1x1"],
		]);
	});

	it("leaves tables without merged cells untouched", () => {
		const table = buildTable([[{ text: "A" }, { text: "B" }], [{ text: "C" }]]);

		expect(normalizePastedTableLayout(table)).toBe(false);
		expect(describeRows(table)).toEqual([["A:1x1", "B:1x1"], ["C:1x1"]]);
	});

	it("leaves merged tables that already fit BlockNote's grid untouched", () => {
		const table = buildTable([
			[{ text: "A", rowspan: 2 }, { text: "B" }],
			[{ text: "C" }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(false);
		expect(describeRows(table)).toEqual([["A:1x2", "B:1x1"], ["C:1x1"]]);
	});

	it("fills rows with empty cells where a rowspan pushes cells into a new column", () => {
		const table = buildTable([
			[{ text: "Merged", rowspan: 2 }, { text: "Top" }],
			[{ text: "Left" }, { text: "Right" }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual([
			["Merged:1x2", "Top:1x1", ":1x1"],
			["Left:1x1", "Right:1x1"],
		]);
	});

	it("stops rowspans at the last row", () => {
		const table = buildTable([
			[{ text: "A" }, { text: "Tall", rowspan: 5 }],
			[{ text: "B" }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual([["A:1x1", "Tall:1x2"], ["B:1x1"]]);
	});

	it("stops colspans before a slot a rowspan already holds", () => {
		const table = buildTable([
			[{ text: "A" }, { text: "B", rowspan: 2 }],
			[{ text: "Wide", colspan: 3 }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual([["A:1x1", "B:1x2"], ["Wide:1x1"]]);
	});

	it("drops rows without cells and shortens the rowspans over them", () => {
		const table = buildTable([
			[
				{ text: "A", rowspan: 3 },
				{ text: "B", rowspan: 2 },
			],
			[],
			[{ text: "C" }],
		]);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual([["A:1x2", "B:1x1"], ["C:1x1"]]);
	});

	it("drops the merges of a table whose layout would expand far past its cells, keeping every cell", () => {
		// Laid out, each row would need 500 cells: 250,000 for 500 pasted cells.
		const rows: CellSpec[][] = Array.from({ length: 500 }, (_, index) => [
			{ text: `Tall ${index}`, rowspan: 500 },
		]);
		const table = buildTable(rows);

		expect(normalizePastedTableLayout(table)).toBe(true);
		expect(describeRows(table)).toEqual(
			rows.map((_, index) => [`Tall ${index}:1x1`]),
		);
	});
});
