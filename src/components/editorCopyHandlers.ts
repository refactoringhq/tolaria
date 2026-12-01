import type { useCreateBlockNote } from "@blocknote/react";
import type { ClipboardEvent } from "react";
import {
	richEditorClipboardPayload,
	selectedClipboardPayload,
	selectedCodeBlockText,
	selectedEditorRange,
	writeSelectedClipboardPayload,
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
	const payload = selectedClipboardPayloadForEvent(event, editor, selection);
	if (!payload) return;
	if (!hasRichClipboardWriter()) return;
	event.preventDefault();
	void writeSelectedClipboardPayload({
		html: payload.html,
		plainText: payload.plainText || selection?.toString() || "",
	}).catch(() => undefined);
}

function selectedClipboardPayloadForEvent(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
	selection: Selection | null,
): { html: string; plainText: string } | null {
	const range = selectedEditorRange(selection, event.currentTarget);
	if (range) {
		return selectedClipboardPayload(
			range,
			event.currentTarget,
			selection?.toString() ?? "",
		);
	}
	return richEditorClipboardPayload(editor, event.currentTarget);
}

function hasRichClipboardWriter(): boolean {
	return Boolean(
		typeof navigator.clipboard?.write === "function" &&
			typeof ClipboardItem !== "undefined",
	);
}

export function handleEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
) {
	if (!handleCodeBlockCopy(event)) handleSelectedEditorCopy(event, editor);
}
