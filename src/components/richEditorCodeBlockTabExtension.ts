import { createExtension } from "@blocknote/core";
import { getEditorTabIndentWidth } from "../lib/editorTabIndentWidth";
import {
	consumeKeyboardEvent,
	createCaptureKeydownMount,
	isComposingKeyboardEvent,
	type RichEditorView,
} from "./richEditorKeyboard";

const CODE_BLOCK_TYPE = "codeBlock";

type CodeBlockTabEditor = {
	_tiptapEditor?: { view: RichEditorView };
	getTextCursorPosition: () => { block: { type: unknown } };
	isEditable?: boolean;
	prosemirrorView?: RichEditorView;
	transact: (
		callback: (transaction: CodeBlockIndentTransaction) => boolean,
	) => boolean;
};
type CodeBlockTabEvent = Pick<
	KeyboardEvent,
	| "altKey"
	| "ctrlKey"
	| "isComposing"
	| "key"
	| "keyCode"
	| "metaKey"
	| "preventDefault"
	| "stopImmediatePropagation"
> &
	Pick<KeyboardEvent, "shiftKey">;
type CodeBlockIndentTransaction = {
	delete: (from: number, to: number) => void;
	insertText: (text: string) => void;
};

function isTabKey(event: CodeBlockTabEvent): boolean {
	return (
		event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey
	);
}

function isEditable(editor: CodeBlockTabEditor): boolean {
	return editor.isEditable !== false;
}

function readCurrentBlockType(editor: CodeBlockTabEditor): string | null {
	try {
		const position = editor.getTextCursorPosition();
		return typeof position.block.type === "string" ? position.block.type : null;
	} catch {
		return null;
	}
}

function isCodeBlockCursor(editor: CodeBlockTabEditor): boolean {
	return readCurrentBlockType(editor) === CODE_BLOCK_TYPE;
}

function applyCodeBlockIndent(
	editor: CodeBlockTabEditor,
	indentWidth: number,
	outdent: boolean,
): boolean {
	return editor.transact((tr: CodeBlockIndentTransaction) => {
		if (!isCodeBlockCursor(editor)) return false;

		if (!outdent) {
			tr.insertText(" ".repeat(indentWidth));
			return true;
		}

		const selection = editor._tiptapEditor?.view.state.selection;
		if (!selection?.empty) return false;
		const { $from } = selection;
		if (
			!$from.parent.textContent
				.slice(0, $from.parentOffset)
				.endsWith(" ".repeat(indentWidth))
		)
			return false;
		tr.delete($from.pos - indentWidth, $from.pos);
		return true;
	});
}

function shouldHandleCodeBlockTab(
	event: CodeBlockTabEvent,
	editor: CodeBlockTabEditor,
	view?: RichEditorView | null,
): boolean {
	return (
		isTabKey(event) &&
		isEditable(editor) &&
		!isComposingKeyboardEvent(event, view) &&
		isCodeBlockCursor(editor)
	);
}

export const createRichEditorCodeBlockTabExtension = createExtension(
	({ editor }) => {
		const richEditor = editor as CodeBlockTabEditor;

		return {
			key: "richEditorCodeBlockTab",
			mount: createCaptureKeydownMount(richEditor, (event, view) => {
				if (!shouldHandleCodeBlockTab(event, richEditor, view)) return;
				if (
					applyCodeBlockIndent(
						richEditor,
						getEditorTabIndentWidth(),
						event.shiftKey,
					)
				)
					consumeKeyboardEvent(event);
			}),
		} as const;
	},
);
