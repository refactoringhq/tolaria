import { afterEach, describe, expect, it } from "vitest";
import {
	applyEditorTypography,
	codeBlockFontFamilyCss,
	DEFAULT_CODE_BLOCK_FONT_SIZE,
	DEFAULT_EDITOR_FONT_SIZE,
	editorFontChoice,
	editorFontFamilyCss,
	normalizeEditorFontFamily,
	normalizeEditorFontSize,
	resolveEditorFontSize,
	serializeCodeBlockFontSize,
	serializeEditorFontFamily,
	serializeEditorFontSize,
} from "./editorTypography";

const root = document.documentElement;

describe("editor typography settings", () => {
	afterEach(() => {
		root.style.removeProperty("--editor-user-font-family");
		root.style.removeProperty("--editor-font-scale");
		root.style.removeProperty("--editor-code-block-user-font-family");
		root.style.removeProperty("--editor-code-block-user-font-size");
		root.removeAttribute("data-code-block-typography-enabled");
	});

	it("keeps typed font names safe for a quoted CSS value", () => {
		expect(normalizeEditorFontFamily("  Liberation Serif  ")).toBe(
			"Liberation Serif",
		);
		expect(normalizeEditorFontFamily('Evil"; color: red; {x}')).toBe(
			"Evil color: red x",
		);
		expect(normalizeEditorFontFamily("Tab\tName")).toBe("TabName");
		expect(normalizeEditorFontFamily("   ")).toBeNull();
		expect(normalizeEditorFontFamily(null)).toBeNull();
		expect(normalizeEditorFontFamily("x".repeat(150))).toHaveLength(100);
	});

	it("accepts whole sizes inside the supported range only", () => {
		expect(normalizeEditorFontSize(18)).toBe(18);
		expect(normalizeEditorFontSize(17.6)).toBe(18);
		expect(normalizeEditorFontSize(4)).toBeNull();
		expect(normalizeEditorFontSize(80)).toBeNull();
		expect(normalizeEditorFontSize(Number.NaN)).toBeNull();
		expect(resolveEditorFontSize(null)).toBe(DEFAULT_EDITOR_FONT_SIZE);
	});

	it("maps saved values to the Settings font choices", () => {
		expect(editorFontChoice(null)).toBe("default");
		expect(editorFontChoice("serif")).toBe("serif");
		expect(editorFontChoice("Georgia")).toBe("custom");
	});

	it("builds font stacks that fall back to the default editor font", () => {
		expect(editorFontFamilyCss(null)).toBeNull();
		expect(editorFontFamilyCss("serif")).toContain("Georgia");
		expect(editorFontFamilyCss("Liberation Serif")).toMatch(
			/^"Liberation Serif", 'Inter'/,
		);
	});

	it("builds a code font stack that falls back to the existing code font", () => {
		expect(codeBlockFontFamilyCss(null)).toBeNull();
		expect(codeBlockFontFamilyCss("serif")).toContain("Georgia");
		expect(codeBlockFontFamilyCss("Liberation Mono")).toContain(
			"Liberation Mono",
		);
	});

	it("serializes the Settings draft back to stored values", () => {
		expect(serializeEditorFontFamily("default", "Georgia")).toBeNull();
		expect(serializeEditorFontFamily("mono", "")).toBe("mono");
		expect(serializeEditorFontFamily("custom", " Georgia ")).toBe("Georgia");
		expect(serializeEditorFontFamily("custom", "  ")).toBeNull();
		expect(serializeEditorFontSize(DEFAULT_EDITOR_FONT_SIZE)).toBeNull();
		expect(serializeEditorFontSize(18)).toBe(18);
		expect(serializeCodeBlockFontSize(DEFAULT_CODE_BLOCK_FONT_SIZE)).toBeNull();
		expect(serializeCodeBlockFontSize(15)).toBe(15);
	});

	it("applies and clears the editor font on the document root", () => {
		applyEditorTypography(document, { fontFamily: "serif", fontSize: 18 });
		expect(root.style.getPropertyValue("--editor-user-font-family")).toContain(
			"Georgia",
		);
		expect(
			Number(root.style.getPropertyValue("--editor-font-scale")),
		).toBeCloseTo(18 / DEFAULT_EDITOR_FONT_SIZE);

		applyEditorTypography(document, { fontFamily: null, fontSize: null });
		expect(root.style.getPropertyValue("--editor-user-font-family")).toBe("");
		expect(root.style.getPropertyValue("--editor-font-scale")).toBe("");
	});

	it("applies code block typography independently from body typography", () => {
		applyEditorTypography(document, {
			fontFamily: null,
			fontSize: null,
			codeBlockFontFamily: "Liberation Mono",
			codeBlockFontSize: 14,
			codeBlockFontEnabled: true,
		});
		expect(root.style.getPropertyValue("--editor-user-font-family")).toBe("");
		expect(root.style.getPropertyValue("--editor-font-scale")).toBe("");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-family"),
		).toContain("Liberation Mono");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-size"),
		).toBe("14px");

		// Changing the body font must leave the selected code font and size intact.
		applyEditorTypography(document, {
			fontFamily: "serif",
			fontSize: 18,
			codeBlockFontFamily: "Liberation Mono",
			codeBlockFontSize: 14,
			codeBlockFontEnabled: true,
		});
		expect(root.style.getPropertyValue("--editor-user-font-family")).toContain(
			"Georgia",
		);
		expect(root.style.getPropertyValue("--editor-font-scale")).toBe("1.2");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-family"),
		).toContain("Liberation Mono");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-size"),
		).toBe("14px");

		applyEditorTypography(document, {
			fontFamily: "serif",
			fontSize: 18,
			codeBlockFontFamily: null,
			codeBlockFontSize: null,
			codeBlockFontEnabled: true,
		});
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-family"),
		).toBe("");
		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-size"),
		).toBe("14px");
	});

	it("uses the code font size default in pixels when body text is larger", () => {
		applyEditorTypography(document, {
			fontFamily: "serif",
			fontSize: 18,
			codeBlockFontEnabled: true,
		});

		expect(
			root.style.getPropertyValue("--editor-code-block-user-font-size"),
		).toBe("14px");
	});
});
