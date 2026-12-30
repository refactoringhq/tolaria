import DOMPurify from "dompurify";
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

export type SelectedEditorClipboardContents = {
	html: string;
	text: string;
	imageCount: number;
};

function portableImages(
	fragment: DocumentFragment,
	container: HTMLElement,
): HTMLImageElement[] {
	const images = Array.from(fragment.querySelectorAll<HTMLImageElement>("img"));
	const sourceImages = Array.from(
		container.querySelectorAll<HTMLImageElement>("img"),
	);
	images.forEach((copiedImage) => {
		const source = copiedImage.getAttribute("src");
		const sourceImage = sourceImages.find(
			(image) => image.getAttribute("src") === source,
		);
		const dataUrl = sourceImage ? clipboardImageDataUrl(sourceImage) : null;
		if (dataUrl) copiedImage.setAttribute("src", dataUrl);
	});
	return images;
}

function removeEditorWrappers(fragment: DocumentFragment): void {
	Array.from(fragment.querySelectorAll<HTMLElement>("div, span"))
		.reverse()
		.forEach((element) => {
			const parent = element.parentNode;
			if (!parent) return;
			while (element.firstChild)
				parent.insertBefore(element.firstChild, element);
			element.remove();
		});
}

function removeUnsafeClipboardMarkup(fragment: DocumentFragment): void {
	fragment
		.querySelectorAll(
			"script, iframe, object, embed, form, input, button, style",
		)
		.forEach((element) => {
			element.remove();
		});
	removeEditorWrappers(fragment);
	fragment.querySelectorAll<HTMLElement>("*").forEach((element) => {
		Array.from(element.attributes).forEach((attribute) => {
			if (isUnsafeClipboardAttribute(attribute))
				element.removeAttribute(attribute.name);
		});
	});
}

function isUnsafeClipboardAttribute(attribute: Attr): boolean {
	const name = attribute.name.toLowerCase();
	if (["style", "class", "contenteditable", "draggable"].includes(name))
		return true;
	if (hasUnsafeAttributePrefix(name)) return true;
	if (name !== "href") return false;
	return !isSafeClipboardHref(attribute.value);
}

const SAFE_HREF_SCHEMES = ["http", "https", "mailto", "tel"];

/** Allows web, mail and phone links plus scheme-less (relative or fragment) links. */
function isSafeClipboardHref(href: string): boolean {
	const scheme = /^([a-z][a-z\d+.-]*):/i.exec(href.replace(/\s/g, ""));
	return !scheme || SAFE_HREF_SCHEMES.includes(scheme[1].toLowerCase());
}

function hasUnsafeAttributePrefix(name: string): boolean {
	return ["data-", "aria-", "on"].some((prefix) => name.startsWith(prefix));
}

function ensureImagesAreStandalone(fragment: DocumentFragment): void {
	fragment.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		if (image.parentElement?.matches("p, li")) return;
		const paragraph = document.createElement("p");
		image.replaceWith(paragraph);
		paragraph.append(image);
	});
}

export type PortableClipboardHtml = {
	html: string;
	imageCount: number;
};

/** Makes copied editor markup safe and self-contained for other apps. */
export function portableClipboardHtml(
	fragment: DocumentFragment,
	container: HTMLElement,
): PortableClipboardHtml | null {
	const images = portableImages(fragment, container);
	if (images.some((image) => !image.getAttribute("src")?.startsWith("data:")))
		return null;
	removeUnsafeClipboardMarkup(fragment);
	ensureImagesAreStandalone(fragment);
	const clipboardFragment = document.createElement("div");
	clipboardFragment.append(
		DOMPurify.sanitize(fragment, {
			USE_PROFILES: { html: true },
			RETURN_DOM_FRAGMENT: true,
		}),
	);
	return { html: clipboardFragment.innerHTML, imageCount: images.length };
}

export function selectedEditorClipboardContents(
	range: Range,
	container: HTMLElement,
): SelectedEditorClipboardContents | null {
	const portable = portableClipboardHtml(range.cloneContents(), container);
	return portable ? { ...portable, text: range.toString() } : null;
}
