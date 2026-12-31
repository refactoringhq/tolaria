import { BlockNoteEditor } from "@blocknote/core";
import { TextSelection } from "@tiptap/pm/state";
import { expect, it, onTestFinished } from "vitest";
import { schema } from "./editorSchema";
import {
	createRichEditorBlockSelectionExtension,
	richEditorBlockSelectionPluginKey,
} from "./richEditorBlockSelectionExtension";
import { createRichEditorTableEscapeExtension } from "./richEditorTableEscape";

const mount = document.createElement("div");

function mountEditor() {
	document.body.appendChild(mount);
	const editor = BlockNoteEditor.create({
		schema,
		extensions: [
			createRichEditorTableEscapeExtension(),
			createRichEditorBlockSelectionExtension(),
		],
		initialContent: [
			{
				type: "table",
				content: {
					type: "tableContent",
					headerRows: 1,
					rows: [1, 2, 3].map((row) => ({
						cells: ["A", "B", "C"].map((column) => column + row),
					})),
				},
			},
			{ type: "paragraph", content: "Below" },
		],
	});
	editor.mount(mount);
	onTestFinished(() => {
		editor.unmount();
		mount.remove();
	});
	return editor;
}

it.each([
	["B2", false],
	["A1", false],
	["C3", false],
	["B2", true],
] as const)(
	"Escape selects only %s (text selected: %s) and clears on repeat",
	(cell, range) => {
		const editor = mountEditor();
		const view = editor._tiptapEditor.view;
		const { doc } = view.state;
		let start = -1;
		doc.descendants((node, pos) => {
			if (node.isText && node.text === cell) start = pos;
		});
		expect(start).toBeGreaterThan(0);
		view.dispatch(
			view.state.tr.setSelection(
				TextSelection.create(doc, start, start + (range ? cell.length : 0)),
			),
		);
		const pressEscape = () =>
			view.dom.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			);
		pressEscape();
		expect(richEditorBlockSelectionPluginKey.getState(view.state)).toBeNull();
		expect(
			Array.from(
				mount.querySelectorAll(".selectedCell"),
				(el) => el.textContent,
			),
		).toEqual([cell]);
		expect(view.state.doc.eq(doc)).toBe(true);
		pressEscape();
		expect(mount.querySelector(".selectedCell")).toBeNull();
		expect(view.state.selection.$head.parent.textContent).toBe(cell);
		expect(richEditorBlockSelectionPluginKey.getState(view.state)).toBeNull();
	},
);
