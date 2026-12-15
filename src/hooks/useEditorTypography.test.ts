import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useEditorTypography } from "./useEditorTypography";

const root = document.documentElement;

function expectAppliedCodeBlockTypography() {
	expect(
		root.style.getPropertyValue("--editor-code-block-user-font-family"),
	).toContain("Liberation Mono");
	expect(
		root.style.getPropertyValue("--editor-code-block-user-font-size"),
	).toBe("14px");
	expect(root).toHaveAttribute("data-code-block-typography-enabled");
}

describe("useEditorTypography", () => {
	afterEach(() => {
		root.style.removeProperty("--editor-user-font-family");
		root.style.removeProperty("--editor-font-scale");
		root.removeAttribute("data-code-block-typography-enabled");
	});

	it("follows the saved editor font and size without a restart", () => {
		const { rerender } = renderHook(
			({
				fontFamily,
				fontSize,
				codeBlockFontFamily,
				codeBlockFontSize,
			}: {
				fontFamily: string | null;
				fontSize: number | null;
				codeBlockFontFamily: string | null;
				codeBlockFontSize: number | null;
			}) =>
				useEditorTypography({
					fontFamily,
					fontSize,
					codeBlockFontFamily,
					codeBlockFontSize,
					codeBlockFontEnabled: true,
				}),
			{
				initialProps: {
					fontFamily: null,
					fontSize: null,
					codeBlockFontFamily: null,
					codeBlockFontSize: null,
				},
			},
		);
		expect(root.style.getPropertyValue("--editor-user-font-family")).toBe("");

		rerender({
			fontFamily: "Georgia",
			fontSize: 18,
			codeBlockFontFamily: "Liberation Mono",
			codeBlockFontSize: 14,
		});
		expect(root.style.getPropertyValue("--editor-user-font-family")).toMatch(
			/^"Georgia"/,
		);
		expect(
			Number(root.style.getPropertyValue("--editor-font-scale")),
		).toBeCloseTo(1.2);
		expectAppliedCodeBlockTypography();

		rerender({
			fontFamily: null,
			fontSize: null,
			codeBlockFontFamily: null,
			codeBlockFontSize: null,
		});
		expect(root.style.getPropertyValue("--editor-user-font-family")).toBe("");
		expect(root.style.getPropertyValue("--editor-font-scale")).toBe("");
	});

	it("leaves code block typography untouched when the desktop feature is disabled", () => {
		renderHook(() =>
			useEditorTypography({
				fontFamily: null,
				fontSize: null,
				codeBlockFontFamily: "Liberation Mono",
				codeBlockFontSize: 14,
			}),
		);

		expect(root).not.toHaveAttribute("data-code-block-typography-enabled");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-family"),
		).toBe("");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-size"),
		).toBe("");
	});
});
