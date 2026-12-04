import type { TableColumnAlignment } from "./markdownTableAlignment";

export type TableColumnDirection = "left" | "right";

interface TableCellLike {
	props?: Record<string, unknown>;
	[key: string]: unknown;
}

interface TableRowLike {
	cells: TableCellLike[];
	[key: string]: unknown;
}

export interface TableContentLike {
	columnWidths?: Array<number | undefined>;
	rows: TableRowLike[];
	[key: string]: unknown;
}

export interface TableColumnTarget {
	content: TableContentLike;
	column: number;
}

function spansOneCell(cell: TableCellLike): boolean {
	const colspan = Number(cell.props?.colspan ?? 1);
	const rowspan = Number(cell.props?.rowspan ?? 1);
	return colspan === 1 && rowspan === 1;
}

/** Column operations only run on plain grids, which is all Markdown can save. */
export function isPlainTableGrid(content: TableContentLike): boolean {
	const width = content.rows.at(0)?.cells.length ?? 0;
	return content.rows.every(
		(row) => row.cells.length === width && row.cells.every(spansOneCell),
	);
}

export function tableColumnAlignment({
	content,
	column,
}: TableColumnTarget): TableColumnAlignment {
	const alignment = content.rows.at(0)?.cells.at(column)?.props?.textAlignment;
	return alignment === "center" || alignment === "right" ? alignment : "left";
}

export function alignTableColumn(
	{ content, column }: TableColumnTarget,
	alignment: TableColumnAlignment,
): TableContentLike {
	return {
		...content,
		rows: content.rows.map((row) => ({
			...row,
			cells: row.cells.map((cell, index) =>
				index === column
					? { ...cell, props: { ...cell.props, textAlignment: alignment } }
					: cell,
			),
		})),
	};
}

export function canMoveTableColumn(
	{ content, column }: TableColumnTarget,
	direction: TableColumnDirection,
): boolean {
	const target = direction === "left" ? column - 1 : column + 1;
	const width = content.rows.at(0)?.cells.length ?? 0;
	return (
		column >= 0 && target >= 0 && target < width && isPlainTableGrid(content)
	);
}

function swappedNeighbors<T>(values: T[], first: number, second: number): T[] {
	const left = Math.min(first, second);
	return [
		...values.slice(0, left),
		...values.slice(left + 1, left + 2),
		...values.slice(left, left + 1),
		...values.slice(left + 2),
	];
}

export function moveTableColumn(
	target: TableColumnTarget,
	direction: TableColumnDirection,
): TableContentLike | null {
	if (!canMoveTableColumn(target, direction)) return null;
	const { content, column } = target;
	const neighbor = direction === "left" ? column - 1 : column + 1;
	return {
		...content,
		...(content.columnWidths
			? {
					columnWidths: swappedNeighbors(
						content.columnWidths,
						column,
						neighbor,
					),
				}
			: {}),
		rows: content.rows.map((row) => ({
			...row,
			cells: swappedNeighbors(row.cells, column, neighbor),
		})),
	};
}
