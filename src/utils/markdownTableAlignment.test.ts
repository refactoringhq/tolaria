import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect, it } from "vitest";
import { schema } from "../components/editorSchema";
import { tryParseFastMarkdownBlocks } from "../hooks/editorFastMarkdownBlocks";
import {
	blocksToMarkdownDirect,
	serializeBlockNoteMarkdown,
} from "./blockNoteDirectMarkdown";
import {
	injectTableAlignments,
	preProcessMarkdownTables,
	separatorCellAlignment,
} from "./markdownTableAlignment";
import { isTableStart } from "./markdownTables";
import {
	injectRichEditorMarkdownBlocks,
	preProcessRichEditorMarkdown,
} from "./richEditorMarkdown";
import { restoreLossyTableAlignments } from "./tableAlignmentMarkdown";

const alignedTable = [
	"| A | B | C |",
	"| --- | ---: | :---: |",
	"| 1 | 2 | 3 |",
	"| 4 | 5 | 6 |",
].join("\n");

type CellProps = { textAlignment?: string };
type TableBlock = {
	type: string;
	content: { rows: Array<{ cells: Array<{ props?: CellProps }> }> };
};

function columnAlignments(blocks: unknown[], rowIndex = 0): unknown[] {
	const table = blocks.find(
		(block) => (block as TableBlock).type === "table",
	) as TableBlock;
	return (table.content.rows.at(rowIndex)?.cells ?? []).map(
		(cell) => cell.props?.textAlignment ?? "left",
	);
}

async function parseWithBlockNote(markdown: string): Promise<unknown[]> {
	const editor = BlockNoteEditor.create({ schema });
	const parsed = await editor.tryParseMarkdownToBlocks(
		preProcessRichEditorMarkdown(markdown),
	);
	return injectRichEditorMarkdownBlocks(parsed);
}

describe("Markdown table column alignment", () => {
	it("keeps short and one-column separators behind explicit options", () => {
		expect(isTableStart({ line: "A |", nextLine: "| --- |" })).toBe(false);
		expect(
			isTableStart({
				line: "A |",
				nextLine: "| - |",
				options: { allowShortSeparators: true },
			}),
		).toBe(false);
		expect(
			isTableStart({
				line: "A |",
				nextLine: "| - |",
				options: {
					allowShortSeparators: true,
					allowSingleColumn: true,
				},
			}),
		).toBe(true);
	});

	it("retains alignments when opening and saving short separators", async () => {
		const markdown = "| A | B |\n| :-- | --: |\n| 1 | 2 |";
		const blocks = await parseWithBlockNote(markdown);

		expect(blocks).toContainEqual(expect.objectContaining({ type: "table" }));
		expect(blocksToMarkdownDirect(blocks).markdown).toBe(
			"| A | B |\n| --- | ---: |\n| 1 | 2 |",
		);
	});

	it("reads separator markers", () => {
		expect(
			["---", ":---", "---:", ":---:", " :-: "].map(separatorCellAlignment),
		).toEqual([null, "left", "right", "center", "center"]);
	});

	it("keeps right and center markers through a BlockNote reload and save", async () => {
		const blocks = await parseWithBlockNote(alignedTable);
		expect(columnAlignments(blocks)).toEqual(["left", "right", "center"]);
		expect(columnAlignments(blocks, 2)).toEqual(["left", "right", "center"]);
		expect(blocksToMarkdownDirect(blocks).markdown).toBe(alignedTable);
	});

	it("keeps markers through the fast Markdown parser", () => {
		const parsed = tryParseFastMarkdownBlocks(
			preProcessRichEditorMarkdown(alignedTable),
		);
		const blocks = injectRichEditorMarkdownBlocks(parsed.blocks);
		expect(columnAlignments(blocks, 1)).toEqual(["left", "right", "center"]);
		expect(blocksToMarkdownDirect(blocks).markdown).toBe(alignedTable);
	});

	it("leaves header text and unaligned tables untouched", async () => {
		const plain = "| A | B |\n| --- | --- |\n| 1 | 2 |";
		expect(preProcessMarkdownTables(plain)).toBe(plain);
		const blocks = await parseWithBlockNote(
			"| **A** | B |\n| :---: | --- |\n| 1 | 2 |",
		);
		expect(blocksToMarkdownDirect(blocks).markdown).toBe(
			"| **A** | B |\n| :---: | --- |\n| 1 | 2 |",
		);
	});

	it("keeps marker-like text typed in a note as text", async () => {
		const open = String.fromCharCode(0xe000);
		const close = String.fromCharCode(0xe001);
		const forged = `| ${open}TOLARIAALIGN:rr${close}A | B |\n| --- | --- |\n| 1 | 2 |`;
		const blocks = await parseWithBlockNote(forged);
		expect(columnAlignments(blocks, 1)).toEqual(["left", "left"]);
		expect(blocksToMarkdownDirect(blocks).markdown).toBe(forged);
	});

	it("leaves heading and list lines above an aligned separator alone", () => {
		for (const line of ["# a | b", "- a | b", "1. a | b", "> a | b"]) {
			const markdown = `${line}\n--- | ---:`;
			expect(preProcessMarkdownTables(markdown)).toBe(markdown);
		}
	});

	it("keeps markers for tables written without outer pipes", async () => {
		const blocks = await parseWithBlockNote("A | B\n--- | ---:\n1 | 2");
		expect(columnAlignments(blocks, 1)).toEqual(["left", "right"]);
	});

	it("ignores table-like lines inside code fences", () => {
		const fenced = "```\n| A | B |\n| ---: | --- |\n```";
		expect(preProcessMarkdownTables(fenced)).toBe(fenced);
	});

	it("drops stray markers outside tables", () => {
		const marked = preProcessMarkdownTables(alignedTable).split("\n")[0];
		const blocks = injectTableAlignments([
			{ type: "paragraph", content: [{ type: "text", text: marked }] },
		]);
		expect(JSON.stringify(blocks)).toBe(
			JSON.stringify([
				{
					type: "paragraph",
					content: [{ type: "text", text: "| A | B | C |" }],
				},
			]),
		);
	});

	it("writes markers into the lossy serializer output when tables line up", async () => {
		const blocks = await parseWithBlockNote(alignedTable);
		const lossy = "| A | B | C |\n| - | - | - |\n| 1 | 2 | 3 |";
		expect(restoreLossyTableAlignments(lossy, blocks)).toBe(
			"| A | B | C |\n| --- | ---: | :---: |\n| 1 | 2 | 3 |",
		);
		expect(restoreLossyTableAlignments(`${lossy}\n\n${lossy}`, blocks)).toBe(
			`${lossy}\n\n${lossy}`,
		);
	});

	it("keeps the indentation of nested tables in lossy output", async () => {
		const [table] = await parseWithBlockNote(alignedTable);
		const blocks = [{ type: "bulletListItem", content: [], children: [table] }];
		const lossy = "* Item\n\n  | A | B | C |\n  | - | - | - |\n  | 1 | 2 | 3 |";
		expect(restoreLossyTableAlignments(lossy, blocks)).toBe(
			"* Item\n\n  | A | B | C |\n  | --- | ---: | :---: |\n  | 1 | 2 | 3 |",
		);
	});

	it("uses the lossy fallback for unsupported documents", async () => {
		const blocks = [
			...(await parseWithBlockNote(alignedTable)),
			{ type: "unknownBlock", content: [] },
		];
		const editor = {
			blocksToMarkdownLossy: () => "| A | B | C |\n| - | - | - |",
		};
		expect(serializeBlockNoteMarkdown(editor, blocks)).toBe(
			"| A | B | C |\n| --- | ---: | :---: |",
		);
	});
});
