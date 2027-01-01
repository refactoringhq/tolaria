import { tableCellGrid } from "./tableCellGrid";

export interface TableMarkdownCell {
	colspan: unknown;
	rowspan: unknown;
	text: string;
}

// Markdown has no merges. Only a cell's first slot carries its text.
export function layOutTableMarkdownRows(
	rows: TableMarkdownCell[][],
): string[][] {
	return tableCellGrid(rows).map(({ row, width }) =>
		Array.from(
			{ length: width },
			(_, column) => row.get(column)?.cell.text ?? "",
		),
	);
}
