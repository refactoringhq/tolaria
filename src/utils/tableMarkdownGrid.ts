import { isSafeTableSpan } from "./blockNoteTableCardinality";

// Markdown tables cannot merge cells, so a merged cell keeps its text in its
// first slot and leaves the slots it covers empty. Without that, the cells
// after or below it would shift into the wrong columns on save (TOL-691).

export interface TableMarkdownCell {
	colspan: unknown;
	rowspan: unknown;
	text: string;
}

// The text in each filled column of one row.
type GridRow = Map<number, string>;

interface PlacedMarkdownCell {
	cell: TableMarkdownCell;
	column: number;
	grid: GridRow[];
	rowIndex: number;
}

function spanOf(value: unknown): number {
	return typeof value === "number" && isSafeTableSpan(value) ? value : 1;
}

function fillCell({ cell, column, grid, rowIndex }: PlacedMarkdownCell): void {
	const coveredRows = grid.slice(rowIndex, rowIndex + spanOf(cell.rowspan));
	const lastColumn = column + spanOf(cell.colspan);
	for (const row of coveredRows) {
		for (let slot = column; slot < lastColumn; slot++) {
			if (!row.has(slot)) row.set(slot, "");
		}
	}
	coveredRows.at(0)?.set(column, cell.text);
}

function placeRow(
	cells: TableMarkdownCell[],
	rowIndex: number,
	grid: GridRow[],
) {
	const row = grid.at(rowIndex);
	let column = 0;
	for (const cell of cells) {
		while (row?.has(column)) column += 1;
		fillCell({ cell, column, grid, rowIndex });
		column += spanOf(cell.colspan);
	}
}

// Columns no cell covers stay empty, like holes in a sparse array.
function rowTexts(row: GridRow): string[] {
	const width = Math.max(0, ...Array.from(row.keys(), (column) => column + 1));
	return Array.from({ length: width }, (_, column) => row.get(column) ?? "");
}

export function layOutTableMarkdownRows(
	rows: TableMarkdownCell[][],
): string[][] {
	const grid: GridRow[] = rows.map(() => new Map<number, string>());
	rows.forEach((cells, rowIndex) => {
		placeRow(cells, rowIndex, grid);
	});
	return grid.map(rowTexts);
}
