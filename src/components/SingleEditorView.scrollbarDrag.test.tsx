import "./SingleEditorView.testUtils";
import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderEditorHarnessInScrollArea } from "./SingleEditorView.testUtils";

function makeOverflowingScrollArea(scrollArea: HTMLElement) {
	Object.defineProperty(scrollArea, "scrollHeight", { configurable: true, value: 5000 });
	Object.defineProperty(scrollArea, "clientHeight", { configurable: true, value: 800 });
	Object.defineProperty(scrollArea, "clientWidth", { configurable: true, value: 900 });
	Object.defineProperty(scrollArea, "offsetWidth", { configurable: true, value: 900 });
	vi.spyOn(scrollArea, "getBoundingClientRect").mockReturnValue(
		DOMRect.fromRect({ x: 0, y: 0, width: 900, height: 800 }),
	);
}

function dragFrom(target: Element, clientX: number) {
	fireEvent.mouseDown(target, { button: 0, clientX, clientY: 120 });
	fireEvent.mouseMove(window, { buttons: 1, clientX, clientY: 780 });
	fireEvent.mouseUp(window, { clientX, clientY: 780 });
}

describe("SingleEditorView scrollbar drag", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("drags the note scrollbar without selecting note text", () => {
		const { editor, scrollArea } = renderEditorHarnessInScrollArea();
		makeOverflowingScrollArea(scrollArea);

		dragFrom(scrollArea, 895);

		expect(editor._tiptapEditor.view.posAtCoords).not.toHaveBeenCalled();
		expect(editor._tiptapEditor.commands.setTextSelection).not.toHaveBeenCalled();
	});

	it("still selects from the scroll area whitespace left of the scrollbar", () => {
		const { editor, scrollArea } = renderEditorHarnessInScrollArea();
		makeOverflowingScrollArea(scrollArea);
		editor._tiptapEditor.view.posAtCoords.mockReturnValue({ pos: 5 });

		dragFrom(scrollArea, 24);

		expect(editor._tiptapEditor.view.posAtCoords).toHaveBeenCalled();
		expect(editor._tiptapEditor.commands.setTextSelection).toHaveBeenCalled();
	});
});
