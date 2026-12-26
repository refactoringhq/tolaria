import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SheetWorkbookState } from "./sheetEditorTypes";
import { useSheetSelectionChrome } from "./useSheetSelectionChrome";

const workbook = Object.freeze({ generation: 1 }) as SheetWorkbookState;

function SelectionChromeHarness({
	refreshWorkbook = vi.fn(),
}: {
	refreshWorkbook?: () => void;
}) {
	const sheetElementRef = useRef<HTMLDivElement | null>(null);
	useSheetSelectionChrome({
		refreshWorkbook,
		sheetElementRef,
		workbook,
	});

	return (
		<div ref={sheetElementRef}>
			<div className="sheet-container" data-testid="sheet-container" />
		</div>
	);
}

function createIronCalcFillHandle(): HTMLDivElement {
	const handle = document.createElement("div");
	Object.assign(handle.style, {
		backgroundColor: "rgb(242, 153, 74)",
		cursor: "crosshair",
		height: "5px",
		position: "absolute",
		width: "5px",
	});
	return handle;
}

function createIronCalcTextEditor(): HTMLDivElement {
	const editor = document.createElement("div");
	const overlay = document.createElement("div");
	const input = document.createElement("textarea");
	editor.style.color = "rgb(245, 245, 245)";
	input.style.backgroundColor = "transparent";
	input.style.color = "transparent";
	input.spellcheck = false;
	editor.append(overlay, input);
	return editor;
}

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.useRealTimers();
});

describe("useSheetSelectionChrome", () => {
	it("redraws when the grid gains height on open and when the pane narrows without a window resize", () => {
		vi.useFakeTimers();
		const refreshWorkbook = vi.fn();
		const observe = vi.fn();
		const disconnect = vi.fn();
		let resize: (width: number, height: number) => void = () => {};
		vi.stubGlobal(
			"ResizeObserver",
			class {
				observe = observe;
				disconnect = disconnect;
				constructor(
					notify: (
						entries: { contentRect: { width: number; height: number } }[],
					) => void,
				) {
					resize = (width, height) =>
						notify([{ contentRect: { width, height } }]);
				}
			},
		);
		const { unmount } = render(
			<SelectionChromeHarness refreshWorkbook={refreshWorkbook} />,
		);
		resize(800, 0);
		vi.runAllTimers();
		expect(refreshWorkbook).not.toHaveBeenCalled();
		resize(800, 500);
		vi.runAllTimers();
		expect(refreshWorkbook).toHaveBeenCalledTimes(1);
		expect(observe).toHaveBeenCalledWith(screen.getByTestId("sheet-container"));
		resize(400, 500);
		vi.runAllTimers();
		expect(refreshWorkbook).toHaveBeenCalledTimes(2);
		resize(600, 500);
		unmount();
		vi.runAllTimers();
		expect(disconnect).toHaveBeenCalled();
		expect(refreshWorkbook).toHaveBeenCalledTimes(2);
	});

	it("hides a replacement IronCalc fill handle before the next animation frame", async () => {
		vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
		render(<SelectionChromeHarness />);
		const handle = createIronCalcFillHandle();

		await act(async () => {
			screen.getByTestId("sheet-container").appendChild(handle);
			await Promise.resolve();
		});

		expect(handle.style.visibility).toBe("hidden");
		expect(handle.style.pointerEvents).toBe("none");
	});

	it("patches IronCalc text contrast when an editor enters the workbook DOM", async () => {
		render(<SelectionChromeHarness />);
		const editor = createIronCalcTextEditor();

		await act(async () => {
			screen.getByTestId("sheet-container").appendChild(editor);
			await Promise.resolve();
		});

		expect(editor.style.color).toBe("rgb(17, 24, 39)");
	});
});
