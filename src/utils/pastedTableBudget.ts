// Pasted markup is untrusted, so keep the work the merged-cell layout does
// linear in the pasted cells and refuse layouts whose grid would expand far
// past them: a few rowspans could otherwise make the layout fill millions of
// empty cells (TOL-691).

// About a 2,000-row by 100-column table.
export const MAX_LAYOUT_SLOTS = 200_000;

export function widest(widths: number[]): number {
	return widths.reduce((max, width) => Math.max(max, width), 0);
}

export function ownWidth(row: HTMLTableRowElement): number {
	return Array.from(row.cells).reduce((width, cell) => width + cell.colSpan, 0);
}

function emptyRowsBefore(rows: HTMLTableRowElement[]): number[] {
	const counts = [0];
	for (const row of rows) {
		counts.push((counts.at(-1) ?? 0) + (row.cells.length === 0 ? 1 : 0));
	}
	return counts;
}

// ProseMirror drops a row without cells, so each rowspan loses the empty rows
// it covers.
export function removeEmptyRows(table: HTMLTableElement): boolean {
	const rows = Array.from(table.rows);
	const emptyBefore = emptyRowsBefore(rows);
	rows.forEach((row, rowIndex) => {
		for (const cell of Array.from(row.cells)) {
			const end = Math.min(rowIndex + cell.rowSpan, rows.length);
			const covered =
				(emptyBefore.at(end) ?? 0) - (emptyBefore.at(rowIndex + 1) ?? 0);
			cell.rowSpan -= covered;
		}
	});
	const emptyRows = rows.filter((row) => row.cells.length === 0);
	for (const row of emptyRows) row.remove();
	return emptyRows.length > 0;
}

// An upper bound on the slots the layout visits: no row is wider than its own
// cells plus every cell that spans rows, and each cell occupies its spans.
export function layoutSlotBound(rows: HTMLTableRowElement[]): number {
	let rowSpanningWidth = 0;
	let occupied = 0;
	rows.forEach((row, rowIndex) => {
		for (const cell of Array.from(row.cells)) {
			const rowspan = Math.min(cell.rowSpan, rows.length - rowIndex);
			occupied += cell.colSpan * rowspan;
			if (rowspan > 1) rowSpanningWidth += cell.colSpan;
		}
	});
	const width = widest(rows.map(ownWidth)) + rowSpanningWidth;
	return Math.max(rows.length * width, occupied);
}

// Over budget, keep every cell's text and drop the merges: a table without
// spans always fits BlockNote's grid.
export function flattenSpans(rows: HTMLTableRowElement[]): boolean {
	for (const row of rows) {
		for (const cell of Array.from(row.cells)) {
			cell.colSpan = 1;
			cell.rowSpan = 1;
		}
	}
	return true;
}
