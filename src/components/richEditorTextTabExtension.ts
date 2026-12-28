import { createExtension } from "@blocknote/core";
import { getEditorTabIndentWidth } from "../lib/editorTabIndentWidth";
import {
	consumeKeyboardEvent,
	createCaptureKeydownMount,
	isComposingKeyboardEvent,
	type RichEditorView,
} from "./richEditorKeyboard";

const STRUCTURED_BLOCK_TYPES = new Set([
	"bulletListItem",
	"checkListItem",
	"codeBlock",
	"numberedListItem",
	"table",
	"toggleListItem",
]);

type TextTabEditor = {
	_tiptapEditor?: { view: RichEditorView };
	getTextCursorPosition: () => { block: { type: unknown } };
	isEditable?: boolean;
	transact: (
		callback: (transaction: {
			delete: (from: number, to: number) => void;
			insertText: (text: string) => void;
		}) => boolean,
	) => boolean;
};

function isUnmodifiedTab(event: KeyboardEvent): boolean {
	return (
		event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey
	);
}

function isOrdinaryTextCursor(editor: TextTabEditor): boolean {
	try {
		const type = editor.getTextCursorPosition().block.type;
		return typeof type === "string" && !STRUCTURED_BLOCK_TYPES.has(type);
	} catch {
		return false;
	}
}

function shouldHandleTab(
	event: KeyboardEvent,
	editor: TextTabEditor,
	view: RichEditorView | null | undefined,
): boolean {
	return (
		isUnmodifiedTab(event) &&
		editor.isEditable !== false &&
		!isComposingKeyboardEvent(event, view) &&
		isOrdinaryTextCursor(editor)
	);
}

function outdentText(
	transaction: { delete: (from: number, to: number) => void },
	editor: TextTabEditor,
): boolean {
	const selection = editor._tiptapEditor?.view.state.selection;
	if (!selection?.empty) return false;
	const { $from } = selection;
	const width = getEditorTabIndentWidth();
	if (
		!$from.parent.textContent
			.slice(0, $from.parentOffset)
			.endsWith(" ".repeat(width))
	)
		return false;
	transaction.delete($from.pos - width, $from.pos);
	return true;
}

function applyTextIndent(editor: TextTabEditor, event: KeyboardEvent): boolean {
	return editor.transact((transaction) => {
		if (event.shiftKey) return outdentText(transaction, editor);
		transaction.insertText(" ".repeat(getEditorTabIndentWidth()));
		return true;
	});
}

export const createRichEditorTextTabExtension = createExtension(
	({ editor }) => {
		const richEditor = editor as TextTabEditor;
		return {
			key: "richEditorTextTab",
			mount: createCaptureKeydownMount(richEditor, (event, view) => {
				if (
					shouldHandleTab(event, richEditor, view) &&
					applyTextIndent(richEditor, event)
				)
					consumeKeyboardEvent(event);
			}),
		} as const;
	},
);
