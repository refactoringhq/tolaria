import {
	isTableBodyLine,
	scanMarkdownTableLines,
	splitTableRow,
	transformMarkdownBlockTree,
} from "./markdownTables";

export type TableColumnAlignment = "left" | "center" | "right";

type MarkdownText = string;
type MarkdownLine = string;
type SeparatorCell = string;
type AlignmentToken = string;

const PRIVATE_USE_OPEN = String.fromCharCode(0xe000);
const PRIVATE_USE_CLOSE = String.fromCharCode(0xe001);
/** Per-session nonce, so text inside a note can never pass for a parser marker. */
const ALIGNMENT_NONCE = Array.from(
	globalThis.crypto.getRandomValues(new Uint32Array(2)),
	(part) => part.toString(36),
).join("");
const ALIGNMENT_TOKEN_START = `${PRIVATE_USE_OPEN}TOLARIAALIGN${ALIGNMENT_NONCE}:`;
const ALIGNMENT_TOKEN_END = PRIVATE_USE_CLOSE;
const CELL_BREAK_TOKEN = "\uE000TOLARIACELLBREAK\uE001";
const INLINE_CODE_OR_BREAK = /(`+)[^`]*?\1|\\<|<br\s*\/?>/giu;
const ALIGNMENT_CODES = new Map<string, TableColumnAlignment>([
	["c", "center"],
	["l", "left"],
	["r", "right"],
]);

function protectTableCellBreaks(line: string): string {
	return line.replace(INLINE_CODE_OR_BREAK, (token) =>
		/^<br/iu.test(token) ? CELL_BREAK_TOKEN : token,
	);
}

interface TableCellLike {
	props?: Record<string, unknown>;
	[key: string]: unknown;
}

interface TableBlockLike {
	content?: { rows?: Array<{ cells?: unknown[] }> };
	[key: string]: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

/** Read the alignment of one `| :--- |` separator cell; `---` has none. */
export function separatorCellAlignment(
	cell: SeparatorCell,
): TableColumnAlignment | null {
	const trimmed = cell.trim();
	const leading = trimmed.startsWith(":");
	const trailing = trimmed.endsWith(":") && trimmed.length > 1;
	if (leading && trailing) return "center";
	if (trailing) return "right";
	return leading ? "left" : null;
}

function alignmentToken(separatorLine: MarkdownLine): AlignmentToken | null {
	const alignments = splitTableRow(separatorLine).map(separatorCellAlignment);
	if (alignments.every((alignment) => alignment === null)) return null;
	const codes = alignments.map((alignment) => alignment?.charAt(0) ?? "-");
	return `${ALIGNMENT_TOKEN_START}${codes.join("")}${ALIGNMENT_TOKEN_END}`;
}

const BLOCK_MARKER_RE = /^\s*(?:#{1,6}\s|[-*+]\s|\d{1,9}[.)]\s|>)/u;

/** A pipe-less header that opens with a heading, list or quote marker is not a table row. */
function canCarryHeaderToken(headerLine: MarkdownLine): boolean {
	return (
		headerLine.trimStart().startsWith("|") || !BLOCK_MARKER_RE.test(headerLine)
	);
}

function withHeaderToken(
	headerLine: MarkdownLine,
	token: AlignmentToken,
): MarkdownLine {
	return headerLine.replace(/^(\s*\|?\s*)/u, (prefix) => `${prefix}${token}`);
}

interface TablePreprocessState {
	inTable: boolean;
}

function addAlignmentToken(
	line: string,
	nextLine: string,
	tableStart: boolean,
	protectedLine: string,
): string {
	if (!tableStart) return protectedLine;
	const token = alignmentToken(nextLine);
	if (!token || !canCarryHeaderToken(line)) return protectedLine;
	return withHeaderToken(protectedLine, token);
}

function preprocessTableLine(
	state: TablePreprocessState,
	{
		line,
		nextLine,
		fenced,
		tableStart,
		blankLine,
	}: {
		line: string;
		nextLine: string;
		fenced: boolean;
		tableStart: boolean;
		blankLine: boolean;
	},
): string {
	if (/^\r?\n$/u.test(line)) {
		state.inTable = state.inTable && !blankLine;
		return line;
	}
	if (fenced) {
		state.inTable = false;
		return line;
	}
	state.inTable = tableStart || (state.inTable && isTableBodyLine(line));
	const protectedLine = state.inTable ? protectTableCellBreaks(line) : line;
	return addAlignmentToken(line, nextLine, tableStart, protectedLine);
}

function tokenCodes(text: MarkdownText): AlignmentToken | null {
	const start = text.indexOf(ALIGNMENT_TOKEN_START);
	if (start < 0) return null;
	const codesStart = start + ALIGNMENT_TOKEN_START.length;
	const end = text.indexOf(ALIGNMENT_TOKEN_END, codesStart);
	return end < 0 ? null : text.slice(codesStart, end);
}

function withoutTokens(text: MarkdownText): MarkdownText {
	let stripped = text.replaceAll(CELL_BREAK_TOKEN, "\n");
	let codes = tokenCodes(stripped);
	while (codes !== null) {
		stripped = stripped.replace(
			`${ALIGNMENT_TOKEN_START}${codes}${ALIGNMENT_TOKEN_END}`,
			"",
		);
		codes = tokenCodes(stripped);
	}
	return stripped;
}

function headerAlignments(
	block: TableBlockLike,
): Array<TableColumnAlignment | null> {
	const firstCell = JSON.stringify(block.content?.rows?.at(0)?.cells?.at(0));
	const codes = tokenCodes(firstCell ?? "") ?? "";
	return [...codes].map((code) => ALIGNMENT_CODES.get(code) ?? null);
}

function alignedCell(
	cell: unknown,
	alignment: TableColumnAlignment | null | undefined,
): unknown {
	if (!alignment || !isRecord(cell)) return cell;
	const tableCell = cell as TableCellLike;
	return {
		...tableCell,
		props: { ...tableCell.props, textAlignment: alignment },
	};
}

function applyAlignments(block: TableBlockLike): TableBlockLike {
	const alignments = headerAlignments(block);
	if (alignments.length === 0 || !block.content?.rows) return block;
	return {
		...block,
		content: {
			...block.content,
			rows: block.content.rows.map((row) => ({
				...row,
				cells: row.cells?.map((cell, index) =>
					alignedCell(cell, alignments.at(index)),
				),
			})),
		},
	};
}

function containsToken(value: unknown): boolean {
	const text = JSON.stringify(value);
	return (
		text.includes(ALIGNMENT_TOKEN_START) || text.includes(CELL_BREAK_TOKEN)
	);
}

/** Turn the preprocessed column markers into table cell `textAlignment` props. */
export function injectTableAlignments(blocks: unknown[]): unknown[] {
	if (!containsToken(blocks)) return blocks;
	return transformMarkdownBlockTree(blocks, (value) => {
		if (typeof value === "string") return withoutTokens(value);
		return isRecord(value) && value.type === "table"
			? applyAlignments(value as TableBlockLike)
			: value;
	}) as unknown[];
}

/** Table preprocessing for the rich editor parser: cell breaks, then column markers. */
export function preProcessMarkdownTables(markdown: MarkdownText): MarkdownText {
	const state: TablePreprocessState = { inTable: false };
	return scanMarkdownTableLines(
		markdown,
		(context) => preprocessTableLine(state, context),
		{ allowShortSeparators: true },
	);
}

/** Restore what {@link preProcessMarkdownTables} carried through the parser. */
export function injectMarkdownTables<Blocks extends unknown[]>(
	blocks: Blocks,
): Blocks {
	return injectTableAlignments(blocks) as Blocks;
}
