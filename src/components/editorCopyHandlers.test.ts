import { BlockNoteEditor } from "@blocknote/core";
import type { ClipboardEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({
	invokeMock: vi.fn(() => Promise.resolve()),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

import { handleEditorCopy } from "./editorCopyHandlers";
import { schema } from "./editorSchema";

type EditorClipboardEvent = ClipboardEvent<HTMLDivElement>;

const mountedEditors: Array<{ unmount: () => void }> = [];

afterEach(() => {
	invokeMock.mockClear();
	mountedEditors.forEach((editor) => {
		editor.unmount();
	});
	mountedEditors.length = 0;
	document.body.innerHTML = "";
});

function copyEvent(container: HTMLElement) {
	const preventDefault = vi.fn();
	const event = {
		currentTarget: container,
		clipboardData: { setData: vi.fn() },
		preventDefault,
	} as unknown as EditorClipboardEvent;
	return { event, preventDefault };
}

describe("rich editor copy (TOL-683)", () => {
	it("sends nested list markup and Markdown text to the native clipboard", () => {
		const mount = document.createElement("div");
		document.body.append(mount);
		const editor = BlockNoteEditor.create({
			schema,
			initialContent: [
				{ type: "heading", props: { level: 2 }, content: "Plan" },
				{
					type: "bulletListItem",
					content: "Pack",
					children: [{ type: "bulletListItem", content: "Boots" }],
				},
				{ type: "bulletListItem", content: "Leave" },
			],
		});
		editor.mount(mount);
		mountedEditors.push(editor);
		editor._tiptapEditor.commands.selectAll();
		const { event, preventDefault } = copyEvent(mount);

		handleEditorCopy(event, editor as never);

		expect(preventDefault).toHaveBeenCalled();
		expect(invokeMock).toHaveBeenCalledWith("copy_rich_content_to_clipboard", {
			payload: {
				html: "<h2>Plan</h2><ul><li>Pack<ul><li>Boots</li></ul></li><li>Leave</li></ul>",
				text: "## Plan\n\n- Pack\n  - Boots\n- Leave",
			},
		});
	});
});
