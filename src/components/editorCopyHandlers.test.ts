import { invoke } from "@tauri-apps/api/core";
import type { ClipboardEvent } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleEditorCopy } from "./editorCopyHandlers";

vi.mock("@tauri-apps/api/core", () => ({
	invoke: vi.fn().mockResolvedValue(undefined),
}));

afterEach(() => {
	vi.clearAllMocks();
	window.getSelection()?.removeAllRanges();
	document.body.innerHTML = "";
});

describe("handleEditorCopy", () => {
	it("writes selected text and portable images through the native clipboard", async () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<h1>Trip notes</h1><p>Then it rained.</p><img src="data:image/png;base64,abc">';
		document.body.append(container);
		const range = document.createRange();
		range.selectNodeContents(container);
		const selection = window.getSelection();
		if (!selection) throw new Error("browser selection is unavailable");
		selection.addRange(range);
		const event = new Event("copy", { cancelable: true });
		Object.defineProperty(event, "currentTarget", { value: container });
		Object.defineProperty(event, "clipboardData", {
			value: { setData: vi.fn() },
		});

		handleEditorCopy(event as ClipboardEvent<HTMLDivElement>, {} as never);
		await vi.waitFor(() => expect(invoke).toHaveBeenCalledOnce());

		expect(event.defaultPrevented).toBe(true);
		expect(invoke).toHaveBeenCalledWith("copy_rich_content_to_clipboard", {
			payload: {
				html: expect.stringContaining("data:image/png;base64,abc"),
				text: expect.stringContaining("Then it rained."),
			},
		});
	});

	it("keeps an image in a ProseMirror selection when the DOM selection has only text", async () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p>Then it rained.</p><img src="data:image/png;base64,abc">';
		document.body.append(container);
		const paragraph = container.querySelector("p");
		if (!paragraph) throw new Error("selection paragraph is missing");
		const nativeRange = document.createRange();
		nativeRange.selectNodeContents(paragraph);
		const selection = window.getSelection();
		if (!selection) throw new Error("browser selection is unavailable");
		selection.removeAllRanges();
		selection.addRange(nativeRange);
		const editor = {
			prosemirrorState: { selection: { empty: false, from: 0, to: 2 } },
			prosemirrorView: {
				domAtPos: (position: number) => ({
					node: container,
					offset: position === 0 ? 0 : container.childNodes.length,
				}),
			},
		};
		const event = new Event("copy", { cancelable: true });
		Object.defineProperty(event, "currentTarget", { value: container });
		Object.defineProperty(event, "clipboardData", {
			value: { setData: vi.fn() },
		});

		handleEditorCopy(event as ClipboardEvent<HTMLDivElement>, editor as never);
		await vi.waitFor(() => expect(invoke).toHaveBeenCalledOnce());

		const call = vi.mocked(invoke).mock.calls[0];
		expect(call?.[1]).toMatchObject({
			payload: {
				html: expect.stringContaining("data:image/png;base64,abc"),
			},
		});
	});
});
