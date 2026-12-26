import type { MutableRefObject } from "react";
import { useCallback, useEffect, useRef } from "react";
import { cancelFrame, requestFrame } from "../../utils/sheetBrowserScheduling";
import { patchIronCalcEditorTextContrast } from "../../utils/sheetEditorTextContrast";
import { patchIronCalcSelectionChrome } from "../../utils/sheetSelectionChrome";
import type { SheetWorkbookState } from "./sheetEditorTypes";

interface UseSheetSelectionChromeOptions {
	refreshWorkbook: () => void;
	sheetElementRef: MutableRefObject<HTMLDivElement | null>;
	workbook: SheetWorkbookState | null;
}

function patchSheetEditorChrome(container: HTMLDivElement | null): void {
	patchIronCalcSelectionChrome(container);
	patchIronCalcEditorTextContrast(container);
}

function useSelectionChromePatchScheduler(
	sheetElementRef: MutableRefObject<HTMLDivElement | null>,
) {
	const selectionPatchFrameRef = useRef<number | null>(null);

	const scheduleSelectionChromePatch = useCallback(() => {
		if (selectionPatchFrameRef.current !== null) return;
		selectionPatchFrameRef.current = requestFrame(() => {
			selectionPatchFrameRef.current = null;
			patchSheetEditorChrome(sheetElementRef.current);
		});
	}, [sheetElementRef]);

	useEffect(
		() => () => {
			if (selectionPatchFrameRef.current !== null) {
				cancelFrame(selectionPatchFrameRef.current);
				selectionPatchFrameRef.current = null;
			}
		},
		[],
	);

	return scheduleSelectionChromePatch;
}

function useSelectionChromeObserver({
	scheduleSelectionChromePatch,
	sheetElementRef,
	workbook,
}: Pick<UseSheetSelectionChromeOptions, "sheetElementRef" | "workbook"> & {
	scheduleSelectionChromePatch: () => void;
}) {
	useEffect(() => {
		if (workbook) scheduleSelectionChromePatch();
	}, [scheduleSelectionChromePatch, workbook]);

	useEffect(() => {
		const container = sheetElementRef.current;
		if (!container || !workbook) return undefined;

		const observer = new MutationObserver((mutations) => {
			if (mutations.length > 0) patchSheetEditorChrome(container);
		});

		patchSheetEditorChrome(container);
		observer.observe(container, {
			attributeFilter: ["class", "style"],
			attributes: true,
			childList: true,
			subtree: true,
		});

		return () => observer.disconnect();
	}, [scheduleSelectionChromePatch, sheetElementRef, workbook]);
}

// IronCalc measures this element during render. Its first layout can be
// shorter than a row, and pane layout changes need not resize the window.
function observeSheetSize(
	container: HTMLDivElement | null,
	refresh: () => void,
) {
	const grid = container?.querySelector(".sheet-container");
	if (!grid || typeof ResizeObserver === "undefined") return;
	const observer = new ResizeObserver(([{ contentRect }]) => {
		if (contentRect.width > 0 && contentRect.height > 0) refresh();
	});
	observer.observe(grid);
	return observer;
}

function useSheetViewportRefresh({
	refreshWorkbook,
	scheduleSelectionChromePatch,
	sheetElementRef,
	workbook,
}: UseSheetSelectionChromeOptions & {
	scheduleSelectionChromePatch: () => void;
}) {
	// A refresh replaces the workbook state but keeps the same mounted grid.
	const generation = workbook?.generation;
	useEffect(() => {
		if (generation === undefined) return;
		let frame: number | null = null;
		function scheduleRefresh() {
			if (frame !== null) return;
			frame = requestFrame(() => {
				frame = null;
				refreshWorkbook();
				scheduleSelectionChromePatch();
			});
		}
		const observer = observeSheetSize(sheetElementRef.current, scheduleRefresh);
		window.addEventListener("laputa-zoom-change", scheduleRefresh);
		window.addEventListener("resize", scheduleRefresh);
		return () => {
			observer?.disconnect();
			window.removeEventListener("laputa-zoom-change", scheduleRefresh);
			window.removeEventListener("resize", scheduleRefresh);
			if (frame !== null) cancelFrame(frame);
		};
	}, [
		generation,
		refreshWorkbook,
		scheduleSelectionChromePatch,
		sheetElementRef,
	]);
}

export function useSheetSelectionChrome({
	refreshWorkbook,
	sheetElementRef,
	workbook,
}: UseSheetSelectionChromeOptions) {
	const scheduleSelectionChromePatch =
		useSelectionChromePatchScheduler(sheetElementRef);
	useSelectionChromeObserver({
		scheduleSelectionChromePatch,
		sheetElementRef,
		workbook,
	});
	useSheetViewportRefresh({
		refreshWorkbook,
		scheduleSelectionChromePatch,
		sheetElementRef,
		workbook,
	});

	return scheduleSelectionChromePatch;
}
