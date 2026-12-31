// BlockNote lays a pasted table on a grid as wide as its widest row's own
// colspans and as tall as its row count. A rowspan that pushes a later row's
// cells past that grid throws "Unable to create occupancy grid for table"
// mid-paste (TOL-691). Browsers place those cells in extra columns, so lay
// the table out the same way: rowspans stop at the last row, colspans stop at
// an occupied slot, and when rows still overflow the grid, empty cells fill
// every row to a full rectangle, which BlockNote can always place.

import { isSafeTableSpan } from "./blockNoteTableCardinality";
import {
	flattenSpans,
	layoutSlotBound,
	MAX_LAYOUT_SLOTS,
	ownWidth,
	removeEmptyRows,
	widest,
} from "./pastedTableBudget";

// The occupied columns of one row.
type RowSlots = Set<number>;

interface CellSpan {
	colspan: number;
	rowspan: number;
}

interface PlacedCell {
	cell: HTMLTableCellElement;
	column: number;
	rowIndex: number;
	rowSlots: RowSlots;
	slots: RowSlots[];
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
				colspan: isSafeTableSpan(cell.colSpan) ? cell.colSpan : 1,
				rowspan: isSafeTableSpan(cell.rowSpan) ? cell.rowSpan : 1,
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

function firstFreeColumn(slots: RowSlots, from: number): number {
	let column = from;
	while (slots.has(column)) column += 1;
	return column;
}

// A colspan stops at the first occupied slot to its right.
function freeColspan({ cell, column, rowSlots }: PlacedCell): number {
	let length = 1;
	while (length < cell.colSpan && !rowSlots.has(column + length)) length += 1;
	return length;
}

function setSpans(cell: HTMLTableCellElement, span: CellSpan): boolean {
	if (cell.colSpan === span.colspan && cell.rowSpan === span.rowspan)
		return false;
	cell.colSpan = span.colspan;
	cell.rowSpan = span.rowspan;
	return true;
}

function occupy(placed: PlacedCell, span: CellSpan): void {
	const coveredRows = placed.slots.slice(
		placed.rowIndex,
		placed.rowIndex + span.rowspan,
	);
	for (const rowSlots of coveredRows) {
		for (let offset = 0; offset < span.colspan; offset++) {
			rowSlots.add(placed.column + offset);
		}
	}
}

function placeCell(placed: PlacedCell): boolean {
	const { cell, rowIndex, slots } = placed;
	const span: CellSpan = {
		colspan: freeColspan(placed),
		rowspan: Math.min(cell.rowSpan, slots.length - rowIndex),
	};
	const changed = setSpans(cell, span);
	occupy(placed, span);
	return changed;
}

function placeRow(
	row: HTMLTableRowElement,
	rowIndex: number,
	slots: RowSlots[],
): boolean {
	const rowSlots = slots.at(rowIndex) ?? new Set<number>();
	let changed = false;
	let column = 0;
	for (const cell of Array.from(row.cells)) {
		column = firstFreeColumn(rowSlots, column);
		changed = placeCell({ cell, column, rowIndex, rowSlots, slots }) || changed;
		column += cell.colSpan;
	}
	return changed;
}

// A row is as wide as one past its last occupied column.
function slotWidth(slots: RowSlots): number {
	return widest(Array.from(slots, (column) => column + 1));
}

function fillRows(rows: HTMLTableRowElement[], slots: RowSlots[]): boolean {
	const width = widest(slots.map(slotWidth));
	// BlockNote's grid is as wide as the widest row's own cells; a table that
	// fits it already places, so leave its markup alone.
	if (width <= widest(rows.map(ownWidth))) return false;
	let changed = false;
	rows.forEach((row, rowIndex) => {
		// Every occupied slot lies inside the grid, so the rest are free.
		const missing = width - (slots.at(rowIndex)?.size ?? 0);
		for (let added = 0; added < missing; added++) row.insertCell();
		changed = missing > 0 || changed;
	});
	return changed;
}

export function normalizePastedTableLayout(table: HTMLTableElement): boolean {
	const canonicalized = canonicalizeSpans(table);
	if (!hasMergedCell(table)) return canonicalized;

	const removedRows = removeEmptyRows(table);
	const rows = Array.from(table.rows);
	if (layoutSlotBound(rows) > MAX_LAYOUT_SLOTS) return flattenSpans(rows);
	const slots: RowSlots[] = rows.map(() => new Set<number>());
	let changed = false;
	rows.forEach((row, rowIndex) => {
		changed = placeRow(row, rowIndex, slots) || changed;
	});
	return fillRows(rows, slots) || changed || removedRows || canonicalized;
}
