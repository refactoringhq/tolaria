import type { useCreateBlockNote } from "@blocknote/react";
import { invoke } from "@tauri-apps/api/core";
import type { ClipboardEvent } from "react";
import { trackEvent } from "../lib/telemetry";
import {
	selectedCodeBlockText,
	selectedEditorClipboardContents,
	selectedEditorRange,
	selectedRichEditorRange,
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
): void {
	const selection = window.getSelection();
	const range =
		selectedRichEditorRange(editor, event.currentTarget) ??
		selectedEditorRange(selection, event.currentTarget);
	if (!range) return;
	const imageCount = range.cloneContents().querySelectorAll("img").length;
	const contents = selectedEditorClipboardContents(range, event.currentTarget);
	event.preventDefault();
	if (!contents) return;
	void invoke("copy_rich_content_to_clipboard", {
		payload: { html: contents.html, text: contents.text },
	})
		.then(() => {
			if (imageCount > 0)
				trackEvent("rich_note_copied_with_images", {
					selected_image_count: imageCount,
				});
		})
		.catch(() => undefined);
}

export function handleEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
) {
	if (!handleCodeBlockCopy(event)) handleSelectedEditorCopy(event, editor);
}
