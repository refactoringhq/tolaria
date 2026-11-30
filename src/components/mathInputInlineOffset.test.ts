import { describe, expect, it, vi } from "vitest";
import { createMathInputTransform } from "./mathInputExtension";

describe("inline math input positions", () => {
	it("accounts for an earlier inline math node when replacing a later formula", () => {
		const textBeforeCursor = "且电压源的值是 ，电流源值是 $i_L(0^+)$";
		const formulaStart = textBeforeCursor.indexOf("$i_L");
		const mathNode = { nodeSize: 1 };
		const transaction = {
			insertText: vi.fn(() => transaction),
			replaceWith: vi.fn(() => transaction),
			scrollIntoView: vi.fn(() => transaction),
		};
		const view = {
			state: {
				schema: {
					nodes: { mathInline: { createChecked: vi.fn(() => mathNode) } },
				},
				selection: {
					from: textBeforeCursor.length + 1,
					to: textBeforeCursor.length + 1,
					$from: {
						marks: () => [],
						parent: {
							isTextblock: true,
							textBetween: () => textBeforeCursor,
						},
						parentOffset: textBeforeCursor.length + 1,
					},
				},
				storedMarks: null,
				tr: transaction,
			},
		};

		const result = createMathInputTransform().handleBeforeInput(
			{ data: " ", inputType: "insertText" } as InputEvent,
			{ view } as never,
		);

		expect(result?.preventDefault).toBe(true);
		expect(transaction.replaceWith).toHaveBeenCalledWith(
			formulaStart + 1,
			textBeforeCursor.length + 1,
			mathNode,
		);
		expect(transaction.insertText).toHaveBeenCalledWith(" ", formulaStart + 2);
	});
});
