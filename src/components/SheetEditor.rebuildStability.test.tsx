import "./SheetEditor.testUtils";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SheetEditor } from "./SheetEditor";
import {
	getIronCalcMock,
	resetSheetEditorTestState,
} from "./SheetEditor.testUtils";

const ironCalcMock = getIronCalcMock();
const sheetContent = "---\ntype: Sheet\n---\nMetric,January";
const sheetPath = "/vault/budget.md";

afterEach(() => {
	resetSheetEditorTestState();
});

describe("SheetEditor rebuild stability", () => {
	it("keeps the displayed workbook model when the content callback changes", async () => {
		const rendered = render(
			<SheetEditor
				content={sheetContent}
				path={sheetPath}
				onContentChange={vi.fn()}
			/>,
		);
		await screen.findByTestId("ironcalc-workbook");
		const originalModel = ironCalcMock.state.lastModel;
		if (!originalModel)
			throw new Error("Expected the sheet workbook model to be loaded");

		rendered.rerender(
			<SheetEditor
				content={sheetContent}
				path={sheetPath}
				onContentChange={vi.fn()}
			/>,
		);

		await screen.findByTestId("ironcalc-workbook");
		expect(ironCalcMock.state.lastModel).toBe(originalModel);
	});
});
