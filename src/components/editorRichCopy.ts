import { selectedFragmentToHTML } from "@blocknote/core";
import type { useCreateBlockNote } from "@blocknote/react";
import DOMPurify from "dompurify";

export const CODE_BLOCK_SELECTOR = '[data-content-type="codeBlock"]';

type RichEditor = ReturnType<typeof useCreateBlockNote>;

const cachedClipboardImageData = new WeakMap<
	HTMLImageElement,
	{ source: string; dataUrl: string }
>();
const requestedClipboardImageSource = new WeakMap<HTMLImageElement, string>();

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

export function selectedClipboardPayload(
	range: Range,
	container: HTMLElement,
	selectionText: string,
): { html: string; plainText: string } {
	const imageData = new Map<string, string>();
	container.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		if (!range.intersectsNode(image)) return;
		const source = image.getAttribute("src");
		const dataUrl = clipboardImageDataUrl(image);
		if (source && dataUrl) imageData.set(source, dataUrl);
	});
	const fragment = range.cloneContents();
	fragment.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		const source = image.getAttribute("src");
		const dataUrl = source ? imageData.get(source) : undefined;
		if (dataUrl) image.setAttribute("src", dataUrl);
	});
	const wrapper = document.createElement("div");
	wrapper.append(fragment);
	return {
		html: sanitizeClipboardAsHtml(wrapper.innerHTML),
		plainText: selectionText,
	};
}

export function richEditorClipboardPayload(
	editor: RichEditor,
	imageContainer: HTMLElement,
): { html: string; plainText: string } | null {
	try {
		const selection = editor.prosemirrorState?.selection;
		const view = editor.prosemirrorView;
		if (!selection || selection.empty) return null;
		if (!view) return null;
		const fragment = selectedFragmentToHTML(view, editor);
		const html = Reflect.get(fragment, "externalHTML");
		const markdown = Reflect.get(fragment, "markdown");
		if (typeof html !== "string") return null;
		if (html.length === 0) return null;
		return {
			html: sanitizeClipboardAsHtml(
				clipboardMarkupWithCachedImages(html, imageContainer),
			),
			plainText:
				typeof markdown === "string" ? markdownPlainText(markdown) : "",
		};
	} catch {
		return null;
	}
}

function sanitizeClipboardAsHtml(markup: string): string {
	return DOMPurify.sanitize(markup, { USE_PROFILES: { html: true } });
}

function markdownPlainText(markdown: string): string {
	return markdown
		.replace(/!\[[^\]]*\]\([^)]*\)/gu, "")
		.replace(/!\[\[[^\]]*\]\]/gu, "")
		.replace(/^#{1,6}\s+/gmu, "")
		.replace(/^\s*>\s?/gmu, "")
		.replace(/^\s*(?:[-*+]|\d+\.)\s+/gmu, "")
		.replace(/\[([^\]]+)\]\([^)]*\)/gu, "$1")
		.replace(/[`*_]{1,3}/gu, "")
		.replace(/\n{3,}/gu, "\n\n")
		.trim();
}

function clipboardMarkupWithCachedImages(
	markup: string,
	imageContainer: HTMLElement,
): string {
	let result = markup;
	imageContainer.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		const source = image.getAttribute("src");
		const dataUrl = clipboardImageDataUrl(image);
		if (!source || !dataUrl) return;
		result = result.replaceAll(
			`src="${escapeAttribute(source)}"`,
			`src="${dataUrl}"`,
		);
	});
	return result;
}

function escapeAttribute(value: string): string {
	return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

function clipboardImageDataUrl(image: HTMLImageElement): string | null {
	const source = image.getAttribute("src");
	if (!source) return null;
	if (source.startsWith("data:")) return source;
	const cached = cachedClipboardImageData.get(image);
	if (cached?.source === source) return cached.dataUrl;
	return canvasImageDataUrl(image, source);
}

function canvasImageDataUrl(
	image: HTMLImageElement,
	source: string,
): string | null {
	if (!image.complete || image.naturalWidth === 0) return null;
	try {
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) return null;
		context.drawImage(image, 0, 0);
		const mimeType = /\.jpe?g(?:$|[?#])/iu.test(source)
			? "image/jpeg"
			: "image/png";
		return canvas.toDataURL(mimeType);
	} catch {
		return null;
	}
}

export async function writeSelectedClipboardPayload(payload: {
	html: string;
	plainText: string;
}): Promise<void> {
	const clipboardItem = new ClipboardItem({
		"text/html": new Blob([payload.html], { type: "text/html" }),
		"text/plain": new Blob([payload.plainText], { type: "text/plain" }),
	});
	await navigator.clipboard.write([clipboardItem]);
}

export async function cacheClipboardImageForCopy(
	image: HTMLImageElement,
): Promise<void> {
	const source = image.getAttribute("src");
	if (!isCacheableImage(image, source) || imageIsCached(image, source)) return;
	if (requestedClipboardImageSource.get(image) === source) return;
	requestedClipboardImageSource.set(image, source);
	try {
		const dataUrl = await loadImageDataUrl(source);
		if (dataUrl && image.getAttribute("src") === source)
			cachedClipboardImageData.set(image, { source, dataUrl });
	} catch {
		requestedClipboardImageSource.delete(image);
	}
}

function isCacheableImage(
	image: HTMLImageElement,
	source: string | null,
): source is string {
	return Boolean(source?.startsWith("asset:") && image.closest(".bn-editor"));
}

function imageIsCached(image: HTMLImageElement, source: string): boolean {
	return cachedClipboardImageData.get(image)?.source === source;
}

async function loadImageDataUrl(source: string): Promise<string | null> {
	const response = await fetch(source, { mode: "cors" });
	if (!response.ok) return null;
	return imageBlobDataUrl(await response.blob());
}

function imageBlobDataUrl(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			if (typeof reader.result === "string") resolve(reader.result);
			else reject(new Error("Image data could not be read"));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsDataURL(blob);
	});
}

function primeClipboardImageNode(node: Node): void {
	if (node instanceof HTMLImageElement) {
		if (node.closest(".bn-editor")) void cacheClipboardImageForCopy(node);
		return;
	}
	if (!(node instanceof Element)) return;
	node.querySelectorAll<HTMLImageElement>("img").forEach((image) => {
		if (image.closest(".bn-editor")) void cacheClipboardImageForCopy(image);
	});
}

function installClipboardImageCache(): void {
	const body = document.body;
	if (!body) {
		document.addEventListener("DOMContentLoaded", installClipboardImageCache, {
			once: true,
		});
		return;
	}
	const observer = new MutationObserver((records) => {
		for (const record of records) {
			if (record.type === "attributes") primeClipboardImageNode(record.target);
			for (const node of record.addedNodes) primeClipboardImageNode(node);
		}
	});
	observer.observe(body, {
		attributes: true,
		attributeFilter: ["src"],
		childList: true,
		subtree: true,
	});
	body.querySelectorAll<HTMLImageElement>(".bn-editor img").forEach((image) => {
		void cacheClipboardImageForCopy(image);
	});
}

if (typeof document !== "undefined") installClipboardImageCache();
