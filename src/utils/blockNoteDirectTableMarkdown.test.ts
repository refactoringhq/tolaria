import { describe, expect, it } from "vitest";
import { tableMarkdown } from "./blockNoteDirectTableMarkdown";

type CellSpec = { text: string; colspan?: number; rowspan?: number };

function tableBlock(rows: CellSpec[][]) {
	return {
		content: {
			type: "tableContent",
			rows: rows.map((cells) => ({
				cells: cells.map(({ text, colspan = 1, rowspan = 1 }) => ({
					type: "tableCell",
					props: { colspan, rowspan },
					content: [{ type: "text", text, styles: {} }],
				})),
			})),
		},
	};
}

describe("tableMarkdown", () => {
	it("keeps the next cell in column three when a colspan crosses a rowspan (TOL-693)", () => {
		const saved = tableMarkdown(
			tableBlock([
				[{ text: "A" }, { text: "Tall", rowspan: 2 }, { text: "C" }],
				[{ text: "Wide", colspan: 3 }, { text: "Next" }],
			]),
		);

		expect(saved).toBe(
			["| A | Tall | C |", "| --- | --- | --- |", "| Wide |  | Next |"].join(
				"\n",
			),
		);
	});

	it("writes a plain table cell by cell", () => {
		const block = tableBlock([
			[{ text: "Name" }, { text: "Status" }],
			[{ text: "Alpha" }, { text: "Done" }],
		]);

		expect(tableMarkdown(block)).toBe(
			["| Name | Status |", "| --- | --- |", "| Alpha | Done |"].join("\n"),
		);
	});

	it("keeps cells below a rowspan in their own columns (TOL-691)", () => {
		const block = tableBlock([
			[{ text: "Merged", rowspan: 2 }, { text: "Top" }],
			[{ text: "Right" }],
		]);

		expect(tableMarkdown(block)).toBe(
			["| Merged | Top |", "| --- | --- |", "|  | Right |"].join("\n"),
		);
	});

	it("keeps cells after a colspan in their own columns", () => {
		const block = tableBlock([
			[{ text: "Wide", colspan: 2 }, { text: "C" }],
			[{ text: "A" }, { text: "B" }, { text: "D" }],
		]);

		expect(tableMarkdown(block)).toBe(
			["| Wide |  | C |", "| --- | --- | --- |", "| A | B | D |"].join("\n"),
		);
	});

	it("treats unsafe spans as single cells", () => {
		const block = tableBlock([
			[{ text: "A", colspan: Number.MAX_SAFE_INTEGER, rowspan: 1.5 }],
			[{ text: "B" }],
		]);

		expect(tableMarkdown(block)).toBe(["| A |", "| --- |", "| B |"].join("\n"));
	});

	it("writes a wikilink target that would break the row as cell text", () => {
		const block = {
			content: {
				type: "tableContent",
				rows: [
					{
						cells: [
							{
								type: "tableCell",
								content: [
									{ type: "wikilink", props: { target: "a]] | b\nc" } },
								],
							},
						],
					},
				],
			},
		};

		const [cellRow, separatorRow] = tableMarkdown(block).split("\n");
		expect(cellRow.split(/<br>/)).toEqual(["| a]] \\| b", "c |"]);
		expect(separatorRow).toBe("| --- |");
	});
});
