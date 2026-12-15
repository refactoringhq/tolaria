import themeConfig from "../theme.json";

export const EDITOR_FONT_PRESETS = ["system", "serif", "mono"] as const;
export type EditorFontPreset = (typeof EDITOR_FONT_PRESETS)[number];
export const EDITOR_FONT_CHOICES = [
	"default",
	...EDITOR_FONT_PRESETS,
	"custom",
] as const;
export type EditorFontChoice = (typeof EDITOR_FONT_CHOICES)[number];

export const DEFAULT_EDITOR_FONT_SIZE = themeConfig.editor.fontSize;
export const DEFAULT_CODE_BLOCK_FONT_SIZE =
	themeConfig.inlineStyles.code.fontSize;
export const MIN_EDITOR_FONT_SIZE = 10;
export const MAX_EDITOR_FONT_SIZE = 32;
export const EDITOR_FONT_SIZE_OPTIONS = [
	12, 13, 14, 15, 16, 17, 18, 20, 22, 24, 28,
] as const;

const DEFAULT_EDITOR_FONT_STACK = themeConfig.editor.fontFamily;
const MAX_FONT_NAME_LENGTH = 100;
const UNSAFE_FONT_NAME_CHARACTERS = /["'\\;{}<>]/g;
const FONT_FAMILY_PROPERTY = "--editor-user-font-family";
const FONT_SCALE_PROPERTY = "--editor-font-scale";
const CODE_BLOCK_FONT_FAMILY_PROPERTY = "--editor-code-block-user-font-family";
const CODE_BLOCK_FONT_SIZE_PROPERTY = "--editor-code-block-user-font-size";

const PRESET_FONT_STACKS = new Map<string, string>([
	[
		"system",
		"system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
	],
	["serif", "Georgia, 'Iowan Old Style', 'Times New Roman', serif"],
	[
		"mono",
		"'IBM Plex Mono', 'SF Mono', ui-monospace, Menlo, Consolas, monospace",
	],
]);

export interface EditorTypography {
	fontFamily: string | null | undefined;
	fontSize: number | null | undefined;
	codeBlockFontFamily?: string | null;
	codeBlockFontSize?: number | null;
	codeBlockFontEnabled?: boolean;
}

function isEditorFontPreset(value: string): value is EditorFontPreset {
	return (EDITOR_FONT_PRESETS as readonly string[]).includes(value);
}

function withoutControlCharacters(value: string): string {
	return Array.from(value)
		.filter((character) => character >= " ")
		.join("");
}

/** Keeps a typed font name usable inside a quoted CSS font-family value. */
export function normalizeEditorFontFamily(
	value: string | null | undefined,
): string | null {
	if (typeof value !== "string") return null;
	const cleaned = withoutControlCharacters(value)
		.replace(UNSAFE_FONT_NAME_CHARACTERS, "")
		.trim();
	return cleaned.slice(0, MAX_FONT_NAME_LENGTH).trim() || null;
}

export function normalizeEditorFontSize(
	value: number | null | undefined,
): number | null {
	if (typeof value !== "number" || !Number.isFinite(value)) return null;
	const size = Math.round(value);
	return size >= MIN_EDITOR_FONT_SIZE && size <= MAX_EDITOR_FONT_SIZE
		? size
		: null;
}

export function resolveEditorFontSize(
	value: number | null | undefined,
): number {
	return normalizeEditorFontSize(value) ?? DEFAULT_EDITOR_FONT_SIZE;
}

export function editorFontChoice(
	value: string | null | undefined,
): EditorFontChoice {
	const fontFamily = normalizeEditorFontFamily(value);
	if (fontFamily === null) return "default";
	return isEditorFontPreset(fontFamily) ? fontFamily : "custom";
}

/** Custom font names fall back to the default editor font when they are not installed. */
export function editorFontFamilyCss(
	value: string | null | undefined,
): string | null {
	const fontFamily = normalizeEditorFontFamily(value);
	if (fontFamily === null) return null;
	return (
		PRESET_FONT_STACKS.get(fontFamily) ??
		`"${fontFamily}", ${DEFAULT_EDITOR_FONT_STACK}`
	);
}

/** Custom code fonts fall back to the existing code font when not installed. */
export function codeBlockFontFamilyCss(
	value: string | null | undefined,
): string | null {
	const fontFamily = normalizeEditorFontFamily(value);
	if (fontFamily === null) return null;
	const fallback = themeConfig.inlineStyles.code.fontFamily;
	return PRESET_FONT_STACKS.get(fontFamily) ?? `"${fontFamily}", ${fallback}`;
}

export function serializeEditorFontFamily(
	choice: EditorFontChoice,
	customFont: string,
): string | null {
	if (choice === "default") return null;
	if (choice === "custom") return normalizeEditorFontFamily(customFont);
	return choice;
}

export function serializeEditorFontSize(size: number): number | null {
	const normalized = normalizeEditorFontSize(size);
	return normalized === DEFAULT_EDITOR_FONT_SIZE ? null : normalized;
}

export function serializeCodeBlockFontSize(size: number): number | null {
	const normalized = normalizeEditorFontSize(size);
	return normalized === DEFAULT_CODE_BLOCK_FONT_SIZE ? null : normalized;
}

function setOrRemoveProperty(
	root: HTMLElement,
	property: string,
	value: string | null,
): void {
	if (value === null) {
		root.style.removeProperty(property);
		return;
	}
	root.style.setProperty(property, value);
}

export function applyEditorTypography(
	documentObject: Document,
	typography: EditorTypography,
): void {
	const root = documentObject.documentElement;
	const fontSize = normalizeEditorFontSize(typography.fontSize);
	const scale =
		fontSize === null ? null : String(fontSize / DEFAULT_EDITOR_FONT_SIZE);
	setOrRemoveProperty(
		root,
		FONT_FAMILY_PROPERTY,
		editorFontFamilyCss(typography.fontFamily),
	);
	setOrRemoveProperty(root, FONT_SCALE_PROPERTY, scale);
	if (typography.codeBlockFontEnabled) {
		root.setAttribute("data-code-block-typography-enabled", "");
		setOrRemoveProperty(
			root,
			CODE_BLOCK_FONT_FAMILY_PROPERTY,
			codeBlockFontFamilyCss(typography.codeBlockFontFamily),
		);
		const codeBlockFontSize =
			normalizeEditorFontSize(typography.codeBlockFontSize) ??
			DEFAULT_CODE_BLOCK_FONT_SIZE;
		setOrRemoveProperty(
			root,
			CODE_BLOCK_FONT_SIZE_PROPERTY,
			`${codeBlockFontSize}px`,
		);
	} else {
		root.removeAttribute("data-code-block-typography-enabled");
		setOrRemoveProperty(root, CODE_BLOCK_FONT_FAMILY_PROPERTY, null);
		setOrRemoveProperty(root, CODE_BLOCK_FONT_SIZE_PROPERTY, null);
	}
}
