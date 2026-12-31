// BlockNote lays a pasted table on a grid as wide as its widest row's own
// colspans and as tall as its row count. A rowspan that pushes a later row's
// cells past that grid throws "Unable to create occupancy grid for table"
// mid-paste (TOL-691). Browsers place those cells in extra columns, so lay
// the table out the same way: rowspans stop at the last row, colspans stop at
// an occupied slot, and when rows still overflow the grid, empty cells fill
// every row to a full rectangle, which BlockNote can always place.

type RowSlots = boolean[];

interface PlacedCell {
	cell: HTMLTableCellElement;
	column: number;
	rowIndex: number;
	slots: RowSlots[];
}

function hasMergedCell(table: HTMLTableElement): boolean {
	return Array.from(table.rows).some((row) =>
		Array.from(row.cells).some((cell) => cell.colSpan > 1 || cell.rowSpan > 1),
	);
}

function shrinkRowspansOver(
	rows: HTMLTableRowElement[],
	emptyIndex: number,
): void {
	rows.slice(0, emptyIndex).forEach((row, rowIndex) => {
		for (const cell of Array.from(row.cells)) {
			if (rowIndex + cell.rowSpan > emptyIndex) cell.rowSpan -= 1;
		}
	});
}

// ProseMirror drops a row without cells, so the rowspans over it lose a row.
function removeEmptyRows(table: HTMLTableElement): boolean {
	const rows = Array.from(table.rows);
	let removed = false;
	for (let index = rows.length - 1; index >= 0; index--) {
		if (rows[index].cells.length > 0) continue;
		shrinkRowspansOver(rows, index);
		rows[index].remove();
		removed = true;
	}
	return removed;
}

function firstFreeColumn(slots: RowSlots, from: number): number {
	let column = from;
	while (slots[column]) column += 1;
	return column;
}

function freeRunLength(slots: RowSlots, from: number, limit: number): number {
	let length = 1;
	while (length < limit && !slots[from + length]) length += 1;
	return length;
}

function setSpan(
	cell: HTMLTableCellElement,
	attribute: "colSpan" | "rowSpan",
	span: number,
): boolean {
	if (cell[attribute] === span) return false;
	cell[attribute] = span;
	return true;
}

function occupy(placed: PlacedCell, colspan: number, rowspan: number): void {
	for (let row = placed.rowIndex; row < placed.rowIndex + rowspan; row++) {
		for (let offset = 0; offset < colspan; offset++) {
			placed.slots[row][placed.column + offset] = true;
		}
	}
}

function placeCell(placed: PlacedCell): boolean {
	const { cell, column, rowIndex, slots } = placed;
	const colspan = freeRunLength(slots[rowIndex], column, cell.colSpan);
	const rowspan = Math.min(cell.rowSpan, slots.length - rowIndex);
	const changedColspan = setSpan(cell, "colSpan", colspan);
	const changedRowspan = setSpan(cell, "rowSpan", rowspan);
	occupy(placed, colspan, rowspan);
	return changedColspan || changedRowspan;
}

function placeRow(
	row: HTMLTableRowElement,
	rowIndex: number,
	slots: RowSlots[],
): boolean {
	let changed = false;
	let column = 0;
	for (const cell of Array.from(row.cells)) {
		column = firstFreeColumn(slots[rowIndex], column);
		changed = placeCell({ cell, column, rowIndex, slots }) || changed;
		column += cell.colSpan;
	}
	return changed;
}

function freeSlotCount(slots: RowSlots, width: number): number {
	let count = 0;
	for (let column = 0; column < width; column++) {
		if (!slots[column]) count += 1;
	}
	return count;
}

function widest(widths: number[]): number {
	return widths.reduce((max, width) => Math.max(max, width), 0);
}

function ownWidth(row: HTMLTableRowElement): number {
	return Array.from(row.cells).reduce((width, cell) => width + cell.colSpan, 0);
}

function fillRows(rows: HTMLTableRowElement[], slots: RowSlots[]): boolean {
	const width = widest(slots.map((rowSlots) => rowSlots.length));
	// BlockNote's grid is as wide as the widest row's own cells; a table that
	// fits it already places, so leave its markup alone.
	if (width <= widest(rows.map(ownWidth))) return false;
	let changed = false;
	rows.forEach((row, rowIndex) => {
		const missing = freeSlotCount(slots[rowIndex], width);
		for (let added = 0; added < missing; added++) row.insertCell();
		changed = missing > 0 || changed;
	});
	return changed;
}

export function normalizePastedTableLayout(table: HTMLTableElement): boolean {
	if (!hasMergedCell(table)) return false;

	const removedRows = removeEmptyRows(table);
	const rows = Array.from(table.rows);
	const slots: RowSlots[] = rows.map(() => []);
	let changed = false;
	rows.forEach((row, rowIndex) => {
		changed = placeRow(row, rowIndex, slots) || changed;
	});
	return fillRows(rows, slots) || changed || removedRows;
}
