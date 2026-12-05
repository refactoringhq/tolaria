import { scanMarkdownTableLines, splitTableRow } from "./markdownTables";

type MarkdownText = string;
type MarkdownLine = string;
type SeparatorCell = string;

interface TableRowsLike {
	rows?: unknown[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** Markdown separator cell for a column; left is Markdown's default `---`. */
export function separatorCellForAlignment(alignment: unknown): SeparatorCell {
	if (alignment === "center") return ":---:";
	if (alignment === "right") return "---:";
	return "---";
}

/** Column alignments of a BlockNote table, read from its first row. */
export function tableColumnAlignments(rows: unknown[] | undefined): unknown[] {
	const firstRow = rows?.at(0);
	const cells = isRecord(firstRow) ? firstRow.cells : null;
	if (!Array.isArray(cells)) return [];
	return cells.map((cell) =>
		isRecord(cell) && isRecord(cell.props) ? cell.props.textAlignment : null,
	);
}

function collectTableAlignments(blocks: unknown[], tables: unknown[][]): void {
	for (const block of blocks) {
		if (!isRecord(block)) continue;
		if (block.type === "table") {
			const content = block.content as TableRowsLike | undefined;
			tables.push(tableColumnAlignments(content?.rows));
		}
		if (Array.isArray(block.children))
			collectTableAlignments(block.children, tables);
	}
}

function tableSeparatorIndexes(lines: MarkdownLine[]): number[] {
	const indexes: number[] = [];
	scanMarkdownTableLines(
		lines.join("\n"),
		({ tableStart, index }) => {
			if (tableStart) indexes.push((index + 2) / 2);
			return "";
		},
		{ allowShortSeparators: true, allowSingleColumn: true },
	);
	return indexes;
}

function alignedSeparatorLine(
	line: MarkdownLine,
	alignments: unknown[],
): MarkdownLine {
	const cells = splitTableRow(line).map((_, index) =>
		separatorCellForAlignment(alignments.at(index)),
	);
	const indent = /^\s*/u.exec(line)?.[0] ?? "";
	return `${indent}| ${cells.join(" | ")} |`;
}

function hasNonDefaultAlignment(tables: unknown[][]): boolean {
	return tables.some((alignments) =>
		alignments.some(
			(alignment) => separatorCellForAlignment(alignment) !== "---",
		),
	);
}

/** Write column markers into Markdown from BlockNote's lossy serializer. */
export function restoreLossyTableAlignments(
	markdown: MarkdownText,
	blocks: unknown[],
): MarkdownText {
	const tables: unknown[][] = [];
	collectTableAlignments(blocks, tables);
	if (!hasNonDefaultAlignment(tables)) return markdown;
	const lines = markdown.split("\n");
	const separators = tableSeparatorIndexes(lines);
	if (separators.length !== tables.length) return markdown;
	const alignmentsByLine = new Map(
		separators.map((lineIndex, tableIndex) => [
			lineIndex,
			tables.at(tableIndex) ?? [],
		]),
	);
	return lines
		.map((line, index) => {
			const alignments = alignmentsByLine.get(index);
			return alignments ? alignedSeparatorLine(line, alignments) : line;
		})
		.join("\n");
}
