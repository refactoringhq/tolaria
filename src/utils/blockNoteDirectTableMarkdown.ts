import { type InlineItem, serializeInlineItem } from "./blockNoteDirectInline";
import {
	separatorCellForAlignment,
	tableColumnAlignments,
} from "./tableAlignmentMarkdown";

interface TableCellLike {
	content?: InlineItem[];
	[key: string]: unknown;
}

type TableCellValue = string | TableCellLike;

interface TableRowLike {
	cells?: TableCellValue[];
	[key: string]: unknown;
}

interface TableContentLike {
	type?: string;
	rows?: TableRowLike[];
	[key: string]: unknown;
}

interface TableBlockLike {
	content?: unknown;
}

const ESCAPE_TABLE_CELL_RE = /[|\n\r]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

function contentArray(content: unknown): InlineItem[] {
	return Array.isArray(content) ? (content as InlineItem[]) : [];
}

function tableContent(content: unknown): TableContentLike | null {
	return isRecord(content) &&
		content.type === "tableContent" &&
		Array.isArray(content.rows)
		? (content as TableContentLike)
		: null;
}

function escapeTableCellMarkdown(markdown: string): string {
	return markdown
		.replace(/\r\n?/gu, "\n")
		.replace(ESCAPE_TABLE_CELL_RE, (character) =>
			character === "|" ? "\\|" : "<br>",
		);
}

function tableWikilinkMarkdown(item: InlineItem): string {
	const target = item.props?.target;
	if (!target) return "";

	const aliasSeparator = target.indexOf("|");
	if (aliasSeparator < 0) return `[[${target}]]`;

	let targetEnd = aliasSeparator;
	while (target.charAt(targetEnd - 1) === "\\") targetEnd -= 1;
	return `[[${target.slice(0, targetEnd)}${target.slice(aliasSeparator)}]]`;
}

function tableInlineItemMarkdown(item: InlineItem): string {
	return item.type === "wikilink"
		? tableWikilinkMarkdown(item)
		: escapeTableCellMarkdown(serializeInlineItem(item));
}

function tableCellMarkdown(cell: TableCellValue): string {
	if (typeof cell === "string") return escapeTableCellMarkdown(cell);
	return contentArray(cell.content).map(tableInlineItemMarkdown).join("");
}

export function tableMarkdown(block: TableBlockLike): string {
	const content = tableContent(block.content);
	const rows = content?.rows ?? [];
	if (rows.length === 0) return "";

	const cellRows = rows.map((row) => row.cells?.map(tableCellMarkdown) ?? []);
	const width = Math.max(...cellRows.map((row) => row.length), 0);
	if (width === 0) return "";

	const normalizedRows = cellRows.map((row) =>
		Array.from({ length: width }, (_, index) => row.at(index) ?? ""),
	);
	const [head, ...body] = normalizedRows;
	const alignments = tableColumnAlignments(rows);
	return [
		`| ${head.join(" | ")} |`,
		`| ${Array.from({ length: width }, (_, index) => separatorCellForAlignment(alignments.at(index))).join(" | ")} |`,
		...body.map((row) => `| ${row.join(" | ")} |`),
	].join("\n");
}
