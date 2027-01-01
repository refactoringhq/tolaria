import { isSafeTableSpan } from "./blockNoteTableCardinality";

interface CellSpan {
	colspan: unknown;
	rowspan: unknown;
}

interface Placement<T> {
	cell: T;
	colspan: number;
	rowspan: number;
}

// A cell starts at its column key. Covered slots hold null and gaps have no key.
type GridRow<T> = Map<number, Placement<T> | null>;

export function safeSpan(value: unknown): number {
	return typeof value === "number" && isSafeTableSpan(value) ? value : 1;
}

function freeWidth(row: GridRow<unknown>, column: number, limit: number) {
	let width = 1;
	while (width < limit && !row.has(column + width)) width += 1;
	return width;
}

function occupy<T>(rows: GridRow<T>[], column: number, width: number) {
	for (const row of rows) {
		for (let offset = 0; offset < width; offset++)
			row.set(column + offset, null);
	}
}

export function tableCellGrid<T extends CellSpan>(rows: T[][]) {
	const grid: GridRow<T>[] = rows.map(() => new Map());
	return grid.map((row, index) => {
		let column = 0;
		for (const cell of rows.at(index) ?? []) {
			while (row.has(column)) column += 1;
			const colspan = freeWidth(row, column, safeSpan(cell.colspan));
			const rowspan = Math.min(safeSpan(cell.rowspan), rows.length - index);
			occupy(grid.slice(index, index + rowspan), column, colspan);
			row.set(column, { cell, colspan, rowspan });
			column += colspan;
		}
		const width = Array.from(row.keys()).reduce(
			(max, key) => Math.max(max, key + 1),
			0,
		);
		return { row, width };
	});
}
