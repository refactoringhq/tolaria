import { getEditorTabIndentWidth } from "../lib/editorTabIndentWidth";
import type { RichEditorView } from "./richEditorKeyboard";

/** One indent level, as wide as the editor's Tab width setting. */
function codeIndent(): string {
	return " ".repeat(getEditorTabIndentWidth());
}

/** Length of the leading indent that one outdent removes: a tab, or up to one level of spaces. */
function outdentLength(text: string): number {
	if (text.startsWith("\t")) return 1;
	const leadingSpaces = text.search(/[^ ]|$/u);
	return Math.min(leadingSpaces, getEditorTabIndentWidth());
}

export type MacosCodeBlockEditor = {
	getTextCursorPosition: () => { block: { type: unknown } };
	insertBlocks?: (
		blocks: never,
		reference: never,
		placement: "after",
	) => Array<{ id: string }>;
	setTextCursorPosition?: (block: never, placement: "start") => void;
};

type CodeBlockKey = (
	view: RichEditorView,
	editor: MacosCodeBlockEditor,
) => void;

/** Document positions where the lines touched by the selection start, last line first. */
function selectedLineStarts(
	view: RichEditorView,
): Array<{ position: number; text: string }> {
	const { $from, $to } = view.state.selection;
	const blockStart = $from.start();
	// A selection ending at the very start of a line does not include that line.
	const selectionEnd = Math.max($from.pos, Math.min($to.pos, $from.end()) - 1);
	const lines: Array<{ position: number; text: string }> = [];
	let position = blockStart;
	for (const text of $from.parent.textContent.split("\n")) {
		if (position + text.length >= $from.pos && position <= selectionEnd)
			lines.unshift({ position, text });
		position += text.length + 1;
	}
	return lines;
}

function indentLines(view: RichEditorView): void {
	const transaction = view.state.tr;
	for (const { position } of selectedLineStarts(view))
		transaction.insertText(codeIndent(), position);
	view.dispatch(transaction);
}

function outdentLines(view: RichEditorView): void {
	const transaction = view.state.tr;
	for (const { position, text } of selectedLineStarts(view)) {
		const indent = outdentLength(text);
		if (indent > 0) transaction.delete(position, position + indent);
	}
	view.dispatch(transaction);
}

function indent(view: RichEditorView): void {
	if (view.state.selection.empty)
		view.dispatch(view.state.tr.insertText(codeIndent()));
	else indentLines(view);
}

function insertNewline(view: RichEditorView): void {
	view.dispatch(view.state.tr.insertText("\n").scrollIntoView());
}

function exitCodeBlock(
	_view: RichEditorView,
	editor: MacosCodeBlockEditor,
): void {
	const { block } = editor.getTextCursorPosition();
	const paragraph = editor.insertBlocks?.(
		[{ type: "paragraph" }] as never,
		block as never,
		"after",
	)[0];
	if (paragraph) editor.setTextCursorPosition?.(paragraph as never, "start");
}

/** What these keys do in macOS code editors, by `keyboardShortcutName`. */
export const MACOS_CODE_BLOCK_KEYS: ReadonlyMap<string, CodeBlockKey> = new Map(
	[
		["Tab", indent],
		["Shift-Tab", outdentLines],
		["Shift-Enter", insertNewline],
		["Cmd-Enter", exitCodeBlock],
	],
);
