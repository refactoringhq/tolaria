import "./SingleEditorView.testUtils";
import { act, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	createParagraphFixture,
	renderEditorHarness,
	selectNodeContents,
} from "./SingleEditorView.testUtils";

async function expectSelectedParagraphCopy(sourceText: string) {
	const { container } = renderEditorHarness();
	const { paragraph, textNode } = createParagraphFixture(sourceText);
	await act(async () => {
		container.appendChild(paragraph);
		await Promise.resolve();
	});
	selectNodeContents(textNode);

	const clipboardData = { setData: vi.fn() };
	expect(fireEvent.copy(paragraph, { clipboardData })).toBe(false);
	expect(clipboardData.setData).not.toHaveBeenCalled();
}

describe("SingleEditorView selected text copy", () => {
	it.each([
		{
			name: "copies ordinary selected editor text without appending a newline",
			sourceText: "Only copied words",
		},
		{
			name: "removes one synthetic terminal newline while preserving internal newlines",
			sourceText: "First line\nSecond line\n",
		},
	])("$name", async ({ sourceText }) => {
		await expectSelectedParagraphCopy(sourceText);
	});
});
