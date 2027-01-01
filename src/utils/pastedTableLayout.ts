// BlockNote lays a pasted table on a grid as wide as its widest row's own
// colspans and as tall as its row count. A rowspan that pushes a later row's
// cells past that grid throws "Unable to create occupancy grid for table"
// mid-paste (TOL-691). Browsers place those cells in extra columns, so lay
// the table out the same way: rowspans stop at the last row, colspans stop at
// an occupied slot, and when rows still overflow the grid, empty cells fill
// every row to a full rectangle, which BlockNote can always place.

import {
	flattenSpans,
	layoutSlotBound,
	MAX_LAYOUT_SLOTS,
	ownWidth,
	removeEmptyRows,
	widest,
} from "./pastedTableBudget";
import { safeSpan, tableCellGrid } from "./tableCellGrid";

interface CellSpan {
	colspan: number;
	rowspan: number;
}

// Layout trusts every span, so first reset the ones BlockNote cannot size
// (zero, which HTML reads as "to the end", fractional, negative or over
// MAX_TABLE_SPAN) to 1, as the paste guard does (TOL-452). That also bounds
// the slots each cell can occupy.
function canonicalizeSpans(table: HTMLTableElement): boolean {
	let changed = false;
	for (const row of Array.from(table.rows)) {
		for (const cell of Array.from(row.cells)) {
			const span: CellSpan = {
				colspan: safeSpan(cell.colSpan),
				rowspan: safeSpan(cell.rowSpan),
			};
			changed = setSpans(cell, span) || changed;
		}
	}
	return changed;
}

function hasMergedCell(table: HTMLTableElement): boolean {
	return Array.from(table.rows).some((row) =>
		Array.from(row.cells).some((cell) => cell.colSpan > 1 || cell.rowSpan > 1),
	);
}

function setSpans(cell: HTMLTableCellElement, span: CellSpan): boolean {
	if (cell.colSpan === span.colspan && cell.rowSpan === span.rowspan)
		return false;
	cell.colSpan = span.colspan;
	cell.rowSpan = span.rowspan;
	return true;
}

function fillRows(
	rows: HTMLTableRowElement[],
	width: number,
	occupied: number[],
): boolean {
	// BlockNote's grid is as wide as the widest row's own cells; a table that
	// fits it already places, so leave its markup alone.
	if (width <= widest(rows.map(ownWidth))) return false;
	let changed = false;
	rows.forEach((row, rowIndex) => {
		// Every occupied slot lies inside the grid, so the rest are free.
		const missing = width - (occupied.at(rowIndex) ?? 0);
		for (let added = 0; added < missing; added++) row.insertCell();
		changed = missing > 0 || changed;
	});
	return changed;
}

function applyMergedLayout(rows: HTMLTableRowElement[]): boolean {
	const grid = tableCellGrid(
		rows.map((row) =>
			Array.from(row.cells, (element) => ({
				element,
				colspan: element.colSpan,
				rowspan: element.rowSpan,
			})),
		),
	);
	let changed = false;
	for (const { row } of grid) {
		for (const placement of row.values()) {
			if (placement)
				changed = setSpans(placement.cell.element, placement) || changed;
		}
	}
	const width = widest(grid.map((entry) => entry.width));
	const occupied = grid.map(({ row }) => row.size);
	return fillRows(rows, width, occupied) || changed;
}

export function normalizePastedTableLayout(table: HTMLTableElement): boolean {
	const canonicalized = canonicalizeSpans(table);
	if (!hasMergedCell(table)) return canonicalized;

	const removedRows = removeEmptyRows(table);
	const rows = Array.from(table.rows);
	if (layoutSlotBound(rows) > MAX_LAYOUT_SLOTS) return flattenSpans(rows);
	return applyMergedLayout(rows) || removedRows || canonicalized;
}
