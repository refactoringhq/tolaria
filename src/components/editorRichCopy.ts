import type { useCreateBlockNote } from "@blocknote/react";
import { clipboardImageDataUrl } from "./editorClipboardImageCache";

export const CODE_BLOCK_SELECTOR = '[data-content-type="codeBlock"]';

function nodeElement(node: Node | null): HTMLElement | null {
	if (!node) return null;
	if (node instanceof HTMLElement) return node;
	return node.parentElement;
}

export function eventTargetElement(
	target: EventTarget | null,
): HTMLElement | null {
	if (!(target instanceof Node)) return null;
	return nodeElement(target);
}

export function codeBlockText(codeBlock: HTMLElement): string {
	return codeBlock.querySelector<HTMLElement>("pre code")?.textContent ?? "";
}

function activeRange(
	selection: Selection | null,
	container: HTMLElement,
): Range | null {
	if (selection?.rangeCount !== 1) return null;
	if (selection.isCollapsed) return null;
	const range = selection.getRangeAt(0);
	return rangeIsInside(range, container) ? range : null;
}

function rangeIsInside(range: Range, container: HTMLElement): boolean {
	const start = nodeElement(range.startContainer);
	const end = nodeElement(range.endContainer);
	if (!start || !end) return false;
	return container.contains(start) && container.contains(end);
}

export function selectedEditorRange(
	selection: Selection | null,
	container: HTMLElement,
): Range | null {
	return activeRange(selection, container);
}

export function selectedRichEditorRange(
	editor: ReturnType<typeof useCreateBlockNote>,
	container: HTMLElement,
): Range | null {
	const selection = editor.prosemirrorState?.selection;
	const view = editor.prosemirrorView;
	if (!selection) return null;
	if (selection.empty) return null;
	if (!view) return null;
	try {
		const start = view.domAtPos(selection.from);
		const end = view.domAtPos(selection.to);
		const range = document.createRange();
		range.setStart(start.node, start.offset);
		range.setEnd(end.node, end.offset);
		return rangeIsInside(range, container) ? range : null;
	} catch {
		return null;
	}
}

export function selectedCodeBlockText(options: {
	selection: Selection | null;
	container: HTMLElement;
}): string | null {
	const range = activeRange(options.selection, options.container);
	if (!range) return null;
	const block = nodeElement(
		range.commonAncestorContainer,
	)?.closest<HTMLElement>(CODE_BLOCK_SELECTOR);
	if (!block || !options.container.contains(block)) return null;
	if (
		!block.contains(nodeElement(range.startContainer)) ||
		!block.contains(nodeElement(range.endContainer))
	)
		return null;
	return (
		range.cloneContents().textContent ?? options.selection?.toString() ?? ""
	);
}

export function copySelectedRangeWithImages(
	range: Range,
	container: HTMLElement,
	selection: Selection,
): boolean {
	const fragment = range.cloneContents();
	fragment.querySelectorAll<HTMLImageElement>("img").forEach((copiedImage) => {
		const source = copiedImage.getAttribute("src");
		const sourceImage = source
			? [...container.querySelectorAll<HTMLImageElement>("img")].find(
					(image) => image.getAttribute("src") === source,
				)
			: undefined;
		const dataUrl = sourceImage ? clipboardImageDataUrl(sourceImage) : null;
		if (dataUrl) copiedImage.setAttribute("src", dataUrl);
	});
	fragment.querySelectorAll<HTMLElement>("*").forEach((element) => {
		element.removeAttribute("style");
		element.removeAttribute("class");
		Array.from(element.attributes)
			.filter((attribute) => attribute.name.startsWith("data-"))
			.forEach((attribute) => {
				element.removeAttribute(attribute.name);
			});
	});
	const temporaryEditor = document.createElement("div");
	temporaryEditor.contentEditable = "true";
	temporaryEditor.setAttribute("contenteditable", "true");
	temporaryEditor.setAttribute("aria-hidden", "true");
	temporaryEditor.style.cssText =
		"position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden";
	temporaryEditor.append(fragment);
	document.body.append(temporaryEditor);
	const selectedRanges = Array.from(
		{ length: selection.rangeCount },
		(_, index) => selection.getRangeAt(index).cloneRange(),
	);
	const activeElement = document.activeElement;
	const copyRange = document.createRange();
	copyRange.selectNodeContents(temporaryEditor);
	temporaryEditor.focus({ preventScroll: true });
	selection.removeAllRanges();
	selection.addRange(copyRange);
	let copied = false;
	try {
		copied = document.execCommand("copy");
	} catch {
		copied = false;
	} finally {
		temporaryEditor.remove();
		selection.removeAllRanges();
		selectedRanges.forEach((selectedRange) => {
			selection.addRange(selectedRange);
		});
		if (activeElement instanceof HTMLElement) activeElement.focus();
	}
	return copied;
}
