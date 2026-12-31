import { isSafeTableSpan } from "./blockNoteTableCardinality";

// Markdown tables cannot merge cells, so a merged cell keeps its text in its
// first slot and leaves the slots it covers empty. Without that, the cells
// after or below it would shift into the wrong columns on save (TOL-691).

export interface TableMarkdownCell {
	colspan: unknown;
	rowspan: unknown;
	text: string;
}

type GridRow = (string | undefined)[];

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
	const lastRow = Math.min(rowIndex + spanOf(cell.rowspan), grid.length);
	const lastColumn = column + spanOf(cell.colspan);
	for (let row = rowIndex; row < lastRow; row++) {
		for (let slot = column; slot < lastColumn; slot++) {
			grid[row][slot] ??= "";
		}
	}
	grid[rowIndex][column] = cell.text;
}

function placeRow(
	cells: TableMarkdownCell[],
	rowIndex: number,
	grid: GridRow[],
) {
	let column = 0;
	for (const cell of cells) {
		while (grid[rowIndex][column] !== undefined) column += 1;
		fillCell({ cell, column, grid, rowIndex });
		column += spanOf(cell.colspan);
	}
}

export function layOutTableMarkdownRows(
	rows: TableMarkdownCell[][],
): string[][] {
	const grid: GridRow[] = rows.map(() => []);
	rows.forEach((cells, rowIndex) => {
		placeRow(cells, rowIndex, grid);
	});
	return grid.map((row) => Array.from(row, (text) => text ?? ""));
}
