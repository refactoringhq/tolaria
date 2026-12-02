import type { useCreateBlockNote } from "@blocknote/react";
import type { ClipboardEvent } from "react";
import { trackEvent } from "../lib/telemetry";
import {
	copySelectedRangeWithImages,
	selectedCodeBlockText,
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
		selectedEditorRange(selection, event.currentTarget) ??
		selectedRichEditorRange(editor, event.currentTarget);
	if (!range || !selection) return;
	if (copySelectedRangeWithImages(range, event.currentTarget, selection)) {
		event.preventDefault();
		const imageCount = range.cloneContents().querySelectorAll("img").length;
		if (imageCount > 0)
			trackEvent("rich_note_copied_with_images", {
				selected_image_count: imageCount,
			});
	}
}

export function handleEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: ReturnType<typeof useCreateBlockNote>,
) {
	if (!handleCodeBlockCopy(event)) handleSelectedEditorCopy(event, editor);
}
