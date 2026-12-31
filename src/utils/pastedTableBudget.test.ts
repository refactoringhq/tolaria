import { describe, expect, it } from "vitest";
import {
	layoutSlotBound,
	MAX_LAYOUT_SLOTS,
	removeEmptyRows,
} from "./pastedTableBudget";

function tableWithRows(cellCounts: number[]): HTMLTableElement {
	const table = document.createElement("table");
	const body = table.createTBody();
	for (const count of cellCounts) {
		const row = body.insertRow();
		for (let index = 0; index < count; index++) row.insertCell();
	}
	return table;
}

describe("pasted table layout budget", () => {
	it("shortens a rowspan by every empty row it covers", () => {
		const table = tableWithRows([1, 0, 0, 1]);
		table.rows[0].cells[0].rowSpan = 4;

		expect(removeEmptyRows(table)).toBe(true);
		expect(table.rows).toHaveLength(2);
		expect(table.rows[0].cells[0].rowSpan).toBe(2);
	});

	it("reports no change when every row has cells", () => {
		expect(removeEmptyRows(tableWithRows([1, 2]))).toBe(false);
	});

	it("bounds the grid by the widest row plus the cells that span rows", () => {
		const table = tableWithRows([2, 2, 2]);
		table.rows[0].cells[0].rowSpan = 3;

		expect(layoutSlotBound(Array.from(table.rows))).toBe(9);
	});

	it("puts a few tall cells over many rows over the budget", () => {
		const table = tableWithRows(Array.from({ length: 1000 }, () => 1));
		for (const row of Array.from(table.rows).slice(0, 300)) {
			row.cells[0].rowSpan = 1000;
		}

		expect(layoutSlotBound(Array.from(table.rows))).toBeGreaterThan(
			MAX_LAYOUT_SLOTS,
		);
	});
});
