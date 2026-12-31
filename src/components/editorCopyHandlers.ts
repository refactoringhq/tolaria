import type { useCreateBlockNote } from "@blocknote/react";
import { invoke } from "@tauri-apps/api/core";
import type { ClipboardEvent } from "react";
import { trackEvent } from "../lib/telemetry";
import { selectedBlockNoteClipboardContents } from "./editorBlockNoteCopy";
import {
	type SelectedEditorClipboardContents,
	selectedCodeBlockText,
	selectedEditorClipboardContents,
	selectedEditorRange,
} from "./editorRichCopy";

type CopyEditor = ReturnType<typeof useCreateBlockNote>;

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

/** `undefined` when nothing is selected, `null` when the selection can't be copied. */
function selectedClipboardContents(
	event: ClipboardEvent<HTMLDivElement>,
	editor: CopyEditor,
): SelectedEditorClipboardContents | null | undefined {
	if (editor.prosemirrorState?.selection.empty === false)
		return selectedBlockNoteClipboardContents(editor, event.currentTarget);
	const range = selectedEditorRange(window.getSelection(), event.currentTarget);
	if (!range) return undefined;
	return selectedEditorClipboardContents(range, event.currentTarget);
}

function writeRichClipboard(contents: SelectedEditorClipboardContents): void {
	const { html, text, imageCount } = contents;
	void invoke("copy_rich_content_to_clipboard", { payload: { html, text } })
		.then(() => {
			if (imageCount > 0)
				trackEvent("rich_note_copied_with_images", {
					selected_image_count: imageCount,
				});
		})
		.catch(() => undefined);
}

function handleSelectedEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: CopyEditor,
): void {
	const contents = selectedClipboardContents(event, editor);
	if (contents === undefined) return;
	event.preventDefault();
	if (contents) writeRichClipboard(contents);
}

export function handleEditorCopy(
	event: ClipboardEvent<HTMLDivElement>,
	editor: CopyEditor,
) {
	if (!handleCodeBlockCopy(event)) handleSelectedEditorCopy(event, editor);
}
