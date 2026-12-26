import { createExtension } from "@blocknote/core";
import { goToNextCell } from "@tiptap/pm/tables";
import {
	consumeKeyboardEvent,
	createCaptureKeydownMount,
	isComposingKeyboardEvent,
	type RichEditorView,
} from "./richEditorKeyboard";

type TableTabEditor = {
	_tiptapEditor?: { view: RichEditorView };
	getTextCursorPosition: () => { block: { type: unknown } };
	isEditable?: boolean;
};

// WebKitGTK reports Shift+Tab (ISO_Left_Tab) as key "Unidentified", code "Tab".
function isTabKey(event: KeyboardEvent): boolean {
	return event.key === "Tab" || event.code === "Tab";
}

function isUnmodifiedTab(event: KeyboardEvent): boolean {
	return isTabKey(event) && !event.altKey && !event.ctrlKey && !event.metaKey;
}

function isTableCursor(editor: TableTabEditor): boolean {
	try {
		return editor.getTextCursorPosition().block.type === "table";
	} catch {
		return false;
	}
}

function shouldHandleTab(
	event: KeyboardEvent,
	editor: TableTabEditor,
	view: RichEditorView | null | undefined,
): view is RichEditorView {
	return (
		Boolean(view) &&
		isUnmodifiedTab(event) &&
		editor.isEditable !== false &&
		!isComposingKeyboardEvent(event, view) &&
		isTableCursor(editor)
	);
}

// Tab and Shift+Tab move between table cells. At the table edges the key is
// still consumed, so it never indents a cell, nests the table or adds a row.
export const createRichEditorTableTabExtension = createExtension(
	({ editor }) => {
		const richEditor = editor as TableTabEditor;
		return {
			key: "richEditorTableTab",
			mount: createCaptureKeydownMount(richEditor, (event, view) => {
				if (!shouldHandleTab(event, richEditor, view)) return;
				goToNextCell(event.shiftKey ? -1 : 1)(view.state, view.dispatch, view);
				consumeKeyboardEvent(event);
			}),
		} as const;
	},
);
