import { createExtension } from "@blocknote/core";
import { Plugin, Selection, TextSelection } from "@tiptap/pm/state";
import { CellSelection, cellAround } from "@tiptap/pm/tables";
import { richEditorBlockSelectionPluginKey } from "./richEditorBlockSelectionExtension";
import {
	consumeKeyboardEvent,
	isComposingKeyboardEvent,
	type RichEditorView,
} from "./richEditorKeyboard";

function tableSelection(selection: Selection): Selection | null {
	if (selection instanceof CellSelection)
		return Selection.near(selection.$headCell);
	if (!(selection instanceof TextSelection)) return null;
	const cell = cellAround(selection.$from);
	if (!cell || cellAround(selection.$to)?.pos !== cell.pos) return null;
	return new CellSelection(cell);
}

function plainEscape(event: KeyboardEvent) {
	return (
		event.key === "Escape" &&
		!event.altKey &&
		!event.ctrlKey &&
		!event.metaKey &&
		!event.shiftKey
	);
}

function handleTableEscape(view: RichEditorView, event: KeyboardEvent) {
	if (!plainEscape(event)) return false;
	if (!view.editable || isComposingKeyboardEvent(event, view)) return false;
	if (richEditorBlockSelectionPluginKey.getState(view.state)) return false;
	const selection = tableSelection(view.state.selection);
	if (!selection) return false;
	consumeKeyboardEvent(event, "bubble");
	view.dispatch(view.state.tr.setSelection(selection));
	return true;
}

export const createRichEditorTableEscapeExtension = createExtension(
	() =>
		({
			key: "richEditorTableEscape",
			runsBefore: ["tolariaRichEditorBlockSelection"],
			prosemirrorPlugins: [
				new Plugin({ props: { handleKeyDown: handleTableEscape } }),
			],
		}) as const,
);
