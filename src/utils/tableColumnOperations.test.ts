import { describe, expect, it } from "vitest";
import {
	alignTableColumn,
	canMoveTableColumn,
	isPlainTableGrid,
	moveTableColumn,
	type TableContentLike,
	tableColumnAlignment,
} from "./tableColumnOperations";

function cell(text: string, props: Record<string, unknown> = {}) {
	return { type: "tableCell", content: [{ type: "text", text }], props };
}

function table(columnWidths?: Array<number | undefined>): TableContentLike {
	return {
		type: "tableContent",
		...(columnWidths ? { columnWidths } : {}),
		rows: [
			{ cells: [cell("A"), cell("B"), cell("C")] },
			{ cells: [cell("1"), cell("2"), cell("3")] },
			{ cells: [cell("4"), cell("5"), cell("6")] },
		],
	};
}

function texts(content: TableContentLike | null, row: number): string[] {
	return (content?.rows.at(row)?.cells ?? []).map(
		(item) => (item.content as Array<{ text: string }>).at(0)?.text ?? "",
	);
}

function alignments(content: TableContentLike): unknown[] {
	return content.rows.map((row) => row.cells[1].props?.textAlignment);
}

describe("table column operations", () => {
	it("aligns every cell in the chosen column and keeps the others", () => {
		const right = alignTableColumn({ content: table(), column: 1 }, "right");
		expect(alignments(right)).toEqual(["right", "right", "right"]);
		expect(right.rows[0].cells[0].props?.textAlignment).toBeUndefined();
		expect(tableColumnAlignment({ content: right, column: 1 })).toBe("right");

		const center = alignTableColumn({ content: right, column: 1 }, "center");
		const left = alignTableColumn({ content: center, column: 1 }, "left");
		expect(tableColumnAlignment({ content: center, column: 1 })).toBe("center");
		expect(alignments(left)).toEqual(["left", "left", "left"]);
	});

	it("moves a column right and back left, with its width", () => {
		const moved = moveTableColumn(
			{ content: table([100, undefined, 50]), column: 0 },
			"right",
		);
		expect(texts(moved, 0)).toEqual(["B", "A", "C"]);
		expect(texts(moved, 1)).toEqual(["2", "1", "3"]);
		expect(moved?.columnWidths).toEqual([undefined, 100, 50]);

		const back = moveTableColumn(
			{ content: moved as TableContentLike, column: 1 },
			"left",
		);
		expect(texts(back, 0)).toEqual(["A", "B", "C"]);
		expect(texts(back, 1)).toEqual(["1", "2", "3"]);
		expect(back?.columnWidths).toEqual([100, undefined, 50]);
	});

	it("does not move past the table edges", () => {
		expect(canMoveTableColumn({ content: table(), column: 0 }, "left")).toBe(
			false,
		);
		expect(canMoveTableColumn({ content: table(), column: 2 }, "right")).toBe(
			false,
		);
		expect(
			moveTableColumn({ content: table(), column: 2 }, "right"),
		).toBeNull();
		expect(
			moveTableColumn({ content: table(), column: 1 }, "left"),
		).not.toBeNull();
	});

	it("skips merged cells, which Markdown cannot save", () => {
		const merged = table();
		merged.rows[1].cells[0] = cell("1", { colspan: 2 });
		expect(isPlainTableGrid(merged)).toBe(false);
		expect(moveTableColumn({ content: merged, column: 0 }, "right")).toBeNull();
	});
});
