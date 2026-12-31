import "./SingleEditorView.testUtils";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderEditorHarness } from "./SingleEditorView.testUtils";

function appendBlockControl(container: HTMLElement, label: string) {
	const editable = document.createElement("div");
	editable.setAttribute("contenteditable", "true");
	const chrome = document.createElement("div");
	chrome.setAttribute("contenteditable", "false");
	const button = document.createElement("button");
	button.textContent = label;
	chrome.appendChild(button);
	editable.appendChild(chrome);
	container.appendChild(editable);
	return button;
}

describe("SingleEditorView block controls", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("leaves focus alone for clicks on buttons in non-editable block chrome", () => {
		const { container, editor } = renderEditorHarness();
		const button = appendBlockControl(container, "Change callout style");
		window.getSelection()?.removeAllRanges();
		editor._tiptapEditor.view.posAtCoords.mockReturnValue({ pos: 17 });

		fireEvent.click(button, { button: 0, clientX: 280, clientY: 120 });

		expect(editor.focus).not.toHaveBeenCalled();
		expect(
			editor._tiptapEditor.commands.setTextSelection,
		).not.toHaveBeenCalled();
	});
});
