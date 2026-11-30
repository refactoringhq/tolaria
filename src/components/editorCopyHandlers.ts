import type { useCreateBlockNote } from "@blocknote/react";
import type { ClipboardEvent } from "react";
import {
	clipboardMarkupWithImages,
	clipboardPlainText,
	richEditorClipboardPayload,
	selectedCodeBlockText,
	selectedEditorDomHtml,
	selectedEditorPlainText,
	selectedEditorRange,
	writeRichEditorClipboardPayload,
} from "./editorRichCopy";

function handleCodeBlockCopy(event: ClipboardEvent<HTMLDivElement>): boolean {
	const codeText = selectedCodeBlockText({
		selection: window.getSelection(),
		container: event.currentTarget,
	});
	if (codeText === null) return false;

	event.clipboardData.setData("text/plain", codeText);
	event.preventDefault();
	return true;
}

function handleSelectedEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
) {
	const selection = window.getSelection();
	const range = selectedEditorRange(selection, event.currentTarget);
	const richPayload = richEditorClipboardPayload(editor);
	if (range || richPayload) {
		writeSelectedEditorClipboard({ event, range, selection, richPayload });
	}
}

function writeSelectedEditorClipboard(options: {
	event: ClipboardEvent<HTMLDivElement>;
	range: Range | null;
	selection: Selection | null;
	richPayload: ReturnType<typeof richEditorClipboardPayload>;
}) {
	const { event, range, selection, richPayload } = options;
	const plainText =
		range && selection
			? selectedEditorPlainText(selection, range)
			: clipboardPlainText(richPayload?.html ?? "");
	if (plainText === null) return;
	event.clipboardData.setData("text/plain", plainText);

	if (richPayload) {
		writeRichEditorClipboardPayload(
			event.clipboardData,
			richPayload,
			event.currentTarget,
		);
	} else if (range) {
		writeDomSelectionClipboard(event, range);
	}

	event.preventDefault();
}

function writeDomSelectionClipboard(
	event: ClipboardEvent<HTMLDivElement>,
	range: Range,
) {
	const markup = selectedEditorDomHtml(range);
	if (markup.length === 0) return;
	event.clipboardData.setData(
		"text/html",
		clipboardMarkupWithImages(markup, event.currentTarget),
	);
}

export function handleEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
) {
	if (!handleCodeBlockCopy(event)) handleSelectedEditorCopy(event, editor);
}
