export const DEFAULT_EDITOR_TAB_INDENT_WIDTH = 4;
export const EDITOR_TAB_INDENT_WIDTH_OPTIONS = [2, 4, 8] as const;

export type EditorTabIndentWidth =
	(typeof EDITOR_TAB_INDENT_WIDTH_OPTIONS)[number];

let currentWidth: EditorTabIndentWidth = DEFAULT_EDITOR_TAB_INDENT_WIDTH;
const subscribers = new Set<(width: EditorTabIndentWidth) => void>();

export function resolveEditorTabIndentWidth(
	value: unknown,
): EditorTabIndentWidth {
	return (
		EDITOR_TAB_INDENT_WIDTH_OPTIONS.find((width) => width === value) ??
		DEFAULT_EDITOR_TAB_INDENT_WIDTH
	);
}

export function getEditorTabIndentWidth(): EditorTabIndentWidth {
	return currentWidth;
}

export function setEditorTabIndentWidth(value: unknown): void {
	const width = resolveEditorTabIndentWidth(value);
	if (width === currentWidth) return;
	currentWidth = width;
	subscribers.forEach((subscriber) => {
		subscriber(width);
	});
}

export function subscribeEditorTabIndentWidth(
	subscriber: (width: EditorTabIndentWidth) => void,
): () => void {
	subscribers.add(subscriber);
	return () => subscribers.delete(subscriber);
}
