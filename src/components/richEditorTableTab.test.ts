import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, describe, expect, it } from "vitest";
import {
	DEFAULT_EDITOR_TAB_INDENT_WIDTH,
	setEditorTabIndentWidth,
} from "../lib/editorTabIndentWidth";
import { schema } from "./editorSchema";
import { createRichEditorCodeBlockTabExtension } from "./richEditorCodeBlockTabExtension";
import { createRichEditorListTabExtension } from "./richEditorListTabExtension";
import { createRichEditorTableTabExtension } from "./richEditorTableTabExtension";
import { createRichEditorTextTabExtension } from "./richEditorTextTabExtension";

type FixtureBlock = PartialBlock<
	typeof schema.blockSchema,
	typeof schema.inlineContentSchema,
	typeof schema.styleSchema
>;
type TestEditor = ReturnType<typeof BlockNoteEditor.create>;

const CELLS = [
	["A1", "B1", "C1"],
	["A2", "B2", "C2"],
	["A3", "B3", "C3"],
];

function fixtureBlocks(): FixtureBlock[] {
	return [
		{ id: "intro", type: "paragraph", content: "Intro" },
		{
			id: "table",
			type: "table",
			content: {
				type: "tableContent",
				rows: CELLS.map((cells) => ({ cells })),
			},
		},
		{ id: "item", type: "bulletListItem", content: "Item" },
		{ id: "nested", type: "bulletListItem", content: "Nested" },
		{ id: "code", type: "codeBlock", content: "code" },
	] as FixtureBlock[];
}

const mounted: Array<() => void> = [];

function mountEditor(): TestEditor {
	const mount = document.createElement("div");
	document.body.appendChild(mount);
	const editor = BlockNoteEditor.create({
		extensions: [
			createRichEditorCodeBlockTabExtension(),
			createRichEditorListTabExtension(),
			createRichEditorTableTabExtension(),
			createRichEditorTextTabExtension(),
		],
		initialContent: fixtureBlocks(),
		schema,
		tabBehavior: "prefer-indent",
	});
	editor.mount(mount);
	mounted.push(() => {
		editor.unmount();
		mount.remove();
	});
	return editor;
}

function placeCursorAtEndOf(editor: TestEditor, text: string): void {
	const view = editor._tiptapEditor.view;
	let target = -1;
	view.state.doc.descendants((node, pos) => {
		if (target >= 0) return false;
		if (node.isTextblock && node.textContent === text) {
			target = pos + 1 + node.content.size;
		}
		return true;
	});
	if (target < 0) throw new Error(`No text block reads "${text}"`);
	view.dispatch(
		view.state.tr.setSelection(TextSelection.create(view.state.doc, target)),
	);
}

function pressTab(editor: TestEditor, shiftKey = false): void {
	editor._tiptapEditor.view.dom.dispatchEvent(
		new KeyboardEvent("keydown", {
			bubbles: true,
			cancelable: true,
			key: "Tab",
			keyCode: 9,
			shiftKey,
		}),
	);
}

function cursorText(editor: TestEditor): string {
	return editor._tiptapEditor.view.state.selection.$head.parent.textContent;
}

function tableRows(editor: TestEditor): string[][] {
	const table = editor.getBlock("table");
	const content = table?.content as {
		rows: Array<{ cells: Array<{ content: Array<{ text?: string }> }> }>;
	};
	return content.rows.map((row) =>
		row.cells.map((cell) => cell.content.map((item) => item.text).join("")),
	);
}

function expectTableUnchanged(editor: TestEditor): void {
	expect(tableRows(editor)).toEqual(CELLS);
}

describe("Tab in a rich editor table cell", () => {
	afterEach(() => {
		setEditorTabIndentWidth(DEFAULT_EDITOR_TAB_INDENT_WIDTH);
		while (mounted.length > 0) mounted.pop()?.();
	});

	it.each([
		{ from: "A1", shiftKey: false, to: "B1" },
		{ from: "C1", shiftKey: false, to: "A2" },
		{ from: "B2", shiftKey: true, to: "A2" },
		{ from: "A2", shiftKey: true, to: "C1" },
	])(
		"moves from $from to $to without adding spaces (shift: $shiftKey)",
		({ from, shiftKey, to }) => {
			const editor = mountEditor();
			placeCursorAtEndOf(editor, from);

			pressTab(editor, shiftKey);

			expect(cursorText(editor)).toBe(to);
			expectTableUnchanged(editor);
		},
	);

	it("stays in the last cell and adds no row on Tab", () => {
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "C3");

		pressTab(editor);

		expect(cursorText(editor)).toBe("C3");
		expectTableUnchanged(editor);
		expect(editor.document.map((block) => block.type)).toEqual([
			"paragraph",
			"table",
			"bulletListItem",
			"bulletListItem",
			"codeBlock",
		]);
	});

	it("stays in the first cell on Shift+Tab", () => {
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "A1");

		pressTab(editor, true);

		expect(cursorText(editor)).toBe("A1");
		expectTableUnchanged(editor);
		expect(editor.document[1]?.type).toBe("table");
	});

	it("handles WebKitGTK Shift+Tab, reported as an Unidentified key", () => {
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "A1");
		const event = new KeyboardEvent("keydown", {
			bubbles: true,
			cancelable: true,
			code: "Tab",
			key: "Unidentified",
			keyCode: 9,
			shiftKey: true,
		});

		editor._tiptapEditor.view.dom.dispatchEvent(event);

		expect(event.defaultPrevented).toBe(true);
		expect(cursorText(editor)).toBe("A1");
		expectTableUnchanged(editor);
	});

	it("leaves Ctrl+Tab and read-only tables alone", () => {
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "A1");
		editor._tiptapEditor.view.dom.dispatchEvent(
			new KeyboardEvent("keydown", {
				bubbles: true,
				ctrlKey: true,
				key: "Tab",
			}),
		);
		expect(cursorText(editor)).toBe("A1");

		editor.isEditable = false;
		pressTab(editor);
		expect(cursorText(editor)).toBe("A1");
		expectTableUnchanged(editor);
	});

	it("moves cells with a custom indent width", () => {
		setEditorTabIndentWidth(2);
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "B1");

		pressTab(editor);

		expect(cursorText(editor)).toBe("C1");
		expectTableUnchanged(editor);
	});

	it("serializes the table without Tab spaces after moving cells", async () => {
		const editor = mountEditor();
		placeCursorAtEndOf(editor, "A1");

		pressTab(editor);

		const markdown = await editor.blocksToMarkdownLossy(editor.document);
		expect(markdown).toContain("| A1 | B1 | C1 |");
		expect(markdown).not.toMatch(/A1 {2,}/u);
	});

	it("keeps the paragraph, list and code block Tab behavior", () => {
		const editor = mountEditor();

		placeCursorAtEndOf(editor, "Intro");
		pressTab(editor);
		expect(editor.getBlock("intro")?.content).toEqual([
			{ type: "text", text: "Intro    ", styles: {} },
		]);

		placeCursorAtEndOf(editor, "Nested");
		pressTab(editor);
		expect(editor.getBlock("item")?.children.map((child) => child.id)).toEqual([
			"nested",
		]);

		placeCursorAtEndOf(editor, "code");
		pressTab(editor);
		expect(editor.getBlock("code")?.content).toEqual([
			{ type: "text", text: "code    ", styles: {} },
		]);
	});
});
