import { useEffect } from "react";
import {
	applyEditorTypography,
	type EditorTypography,
	normalizeEditorFontFamily,
	normalizeEditorFontSize,
} from "../lib/editorTypography";

export function useEditorTypography(typography: EditorTypography): void {
	const normalizedFontFamily = normalizeEditorFontFamily(typography.fontFamily);
	const normalizedFontSize = normalizeEditorFontSize(typography.fontSize);
	const normalizedCodeBlockFontFamily = normalizeEditorFontFamily(
		typography.codeBlockFontFamily,
	);
	const normalizedCodeBlockFontSize = normalizeEditorFontSize(
		typography.codeBlockFontSize,
	);
	const codeBlockFontEnabled = typography.codeBlockFontEnabled ?? false;

	useEffect(() => {
		applyEditorTypography(document, {
			fontFamily: normalizedFontFamily,
			fontSize: normalizedFontSize,
			codeBlockFontFamily: normalizedCodeBlockFontFamily,
			codeBlockFontSize: normalizedCodeBlockFontSize,
			codeBlockFontEnabled,
		});
	}, [
		normalizedFontFamily,
		normalizedFontSize,
		normalizedCodeBlockFontFamily,
		normalizedCodeBlockFontSize,
		codeBlockFontEnabled,
	]);
}
