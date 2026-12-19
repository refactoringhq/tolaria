import { BlockNoteEditor } from "@blocknote/core";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	DEFAULT_EDITOR_TAB_INDENT_WIDTH,
	setEditorTabIndentWidth,
} from "../lib/editorTabIndentWidth";
import { mockMacosPlatform } from "../test/macosPlatform";
import { schema } from "./editorSchema";
import { createRichEditorCodeBlockTabExtension } from "./richEditorCodeBlockTabExtension";

const cleanups: Array<() => void> = [];

function mountCode(content: string) {
	const mount = document.createElement("div");
	document.body.appendChild(mount);
	const editor = BlockNoteEditor.create({
		schema,
		extensions: [createRichEditorCodeBlockTabExtension()],
		initialContent: [{ id: "code", type: "codeBlock", content }],
	});
	editor.mount(mount);
	cleanups.push(() => {
		editor.unmount();
		mount.remove();
	});
	editor.setTextCursorPosition("code", "start");
	const view = editor._tiptapEditor.view;
	const start = view.state.selection.from;

	return {
		editor,
		text: () => view.state.selection.$from.doc.textContent,
		select: (from: number, to: number) => {
			view.dispatch(
				view.state.tr.setSelection(
					TextSelection.create(view.state.doc, start + from, start + to),
				),
			);
		},
		press: (key: string, modifiers: KeyboardEventInit = {}) => {
			view.dom.dispatchEvent(
				new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
					...modifiers,
				}),
			);
		},
	};
}

describe("code block keys on macOS", () => {
	beforeEach(() => mockMacosPlatform());

	afterEach(() => {
		cleanups.splice(0).forEach((cleanup) => {
			cleanup();
		});
		vi.restoreAllMocks();
		setEditorTabIndentWidth(DEFAULT_EDITOR_TAB_INDENT_WIDTH);
	});

	it("indents and outdents every selected line by the configured Tab width", () => {
		setEditorTabIndentWidth(2);
		const code = mountCode("one\ntwo\nthree");
		code.select(1, 5);

		code.press("Tab");
		expect(code.text()).toBe("  one\n  two\nthree");

		code.press("Tab", { shiftKey: true });
		expect(code.text()).toBe("one\ntwo\nthree");
	});

	it("inserts an indent at the cursor", () => {
		const code = mountCode("one");
		code.select(3, 3);

		code.press("Tab");

		expect(code.text()).toBe("one    ");
	});

	it("outdents a tab or at most one indent level of spaces", () => {
		setEditorTabIndentWidth(2);
		const code = mountCode("\tone\n     two\n three");
		code.select(1, 16);

		code.press("Tab", { shiftKey: true });

		expect(code.text()).toBe("one\n   two\nthree");
	});

	it("stays in the code block with Shift+Return and leaves it with Cmd+Return", () => {
		const code = mountCode("one");
		code.select(3, 3);

		code.press("Enter", { shiftKey: true });
		expect(code.text()).toBe("one\n");
		expect(code.editor.getTextCursorPosition().block.id).toBe("code");

		code.press("Enter", { metaKey: true });
		expect(code.editor.getTextCursorPosition().block.type).toBe("paragraph");
	});
});
