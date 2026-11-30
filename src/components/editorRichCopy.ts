import { selectedFragmentToHTML } from "@blocknote/core";
import type { useCreateBlockNote } from "@blocknote/react";

export const CODE_BLOCK_SELECTOR = '[data-content-type="codeBlock"]';
const CLIPBOARD_INLINE_FORMAT_SELECTOR =
	"a, b, code, em, i, s, span, strong, u";
const CLIPBOARD_WIKILINK_SELECTOR = [
	'[data-inline-content-type="wikilink"][data-target]',
	".wikilink[data-target]",
	"[data-wikilink-target]",
].join(",");
const MARKDOWN_WIKILINK_RE = /\[\[[^\]]+\]\]/;

type RichEditor = ReturnType<typeof useCreateBlockNote>;
type ClipboardWriter = Pick<DataTransfer, "setData">;
type ClipboardWikilink = {
	label: string;
	target: string;
};

const cachedClipboardImageData = new WeakMap<
	HTMLImageElement,
	{ source: string; dataUrl: string }
>();
const requestedClipboardImageSource = new WeakMap<HTMLImageElement, string>();

export type RichEditorClipboardPayload = {
	blocknoteHtml: string;
	html: string;
	markdown: string;
};

export function richEditorClipboardPayload(
	editor: RichEditor,
): RichEditorClipboardPayload | null {
	try {
		const selection = editor.prosemirrorState?.selection;
		const view = editor.prosemirrorView;
		if (!selection || selection.empty) return null;
		if (!view) return null;

		const fragment = selectedFragmentToHTML(view, editor);
		const blocknoteHtml = Reflect.get(fragment, "clipboardHTML") as string;
		const html = Reflect.get(fragment, "externalHTML") as string;
		if (blocknoteHtml.length === 0 && html.length === 0) return null;
		return clipboardPayloadFromFragment(fragment, blocknoteHtml, html);
	} catch {
		return null;
	}
}

function clipboardPayloadFromFragment(
	fragment: ReturnType<typeof selectedFragmentToHTML>,
	blocknoteHtml: string,
	html: string,
): RichEditorClipboardPayload {
	return {
		blocknoteHtml,
		html,
		markdown: restoreWikilinkMarkdownFromMarkup(
			fragment.markdown,
			Reflect.get(fragment, "externalHTML") as string,
			Reflect.get(fragment, "clipboardHTML") as string,
		),
	};
}

export function writeRichEditorClipboardPayload(
	clipboardData: ClipboardWriter,
	payload: RichEditorClipboardPayload,
	imageContainer?: HTMLElement,
) {
	const wikilinkPlainText = plainTextForWikilinkMarkdown(payload.markdown);
	const hasImages = payload.html.includes("<img");
	if (wikilinkPlainText !== null && !hasImages) {
		clipboardData.setData("text/plain", wikilinkPlainText);
		clipboardData.setData("text/markdown", payload.markdown);
		clipboardData.setData("text/html", plainTextMarkup(wikilinkPlainText));
		return;
	}
	if (wikilinkPlainText !== null) {
		clipboardData.setData("text/markdown", payload.markdown);
	}

	clipboardData.setData(
		"blocknote/html",
		clipboardPayloadMarkup(payload, "blocknoteHtml", imageContainer),
	);
	clipboardData.setData(
		"text/html",
		clipboardPayloadMarkup(payload, "html", imageContainer),
	);
}

function clipboardPayloadMarkup(
	payload: RichEditorClipboardPayload,
	field: "blocknoteHtml" | "html",
	imageContainer?: HTMLElement,
): string {
	const markup = Reflect.get(payload, field) as string;
	return imageContainer
		? embedSelectedClipboardImages(markup, imageContainer)
		: markup;
}

export function clipboardMarkupWithImages(
	markup: string,
	imageContainer: HTMLElement,
): string {
	return embedSelectedClipboardImages(markup, imageContainer);
}

export function clipboardPlainText(markup: string): string {
	const parsed = new DOMParser().parseFromString(markup, "text/html");
	parsed.querySelectorAll("img").forEach((image) => {
		image.remove();
	});
	return Array.from(parsed.body.children)
		.map((element) => element.textContent?.trim() ?? "")
		.filter(Boolean)
		.join("\n");
}

function embedSelectedClipboardImages(
	markup: string,
	imageContainer: HTMLElement,
): string {
	if (!markup.includes("<img")) return markup;
	const replacements = selectedImageReplacements(markup, imageContainer);
	if (replacements.size === 0) return markup;

	const parsed = new DOMParser().parseFromString(markup, "text/html");
	for (const image of parsed.querySelectorAll("img")) {
		const src = image.getAttribute("src");
		const replacement = src ? replacements.get(src) : undefined;
		if (replacement) image.setAttribute("src", replacement);
	}
	return parsed.body.innerHTML;
}

function selectedImageReplacements(
	markup: string,
	imageContainer: HTMLElement,
): Map<string, string> {
	const replacements = new Map<string, string>();
	const selectedMarkup = new DOMParser().parseFromString(markup, "text/html");
	const sources = Array.from(imageContainer.querySelectorAll("img"));
	for (const selected of selectedMarkup.querySelectorAll("img")) {
		const source = selectedImageSource(selected, sources);
		const dataUrl = source ? clipboardImageDataUrl(source) : null;
		const src = source?.getAttribute("src");
		if (src && dataUrl) replacements.set(src, dataUrl);
	}
	return replacements;
}

function selectedImageSource(
	selected: HTMLImageElement,
	sources: HTMLImageElement[],
): HTMLImageElement | null {
	const selectedUrl = normalizedImageUrl(selected.getAttribute("src"));
	return (
		sources.find(
			(image) => normalizedImageUrl(image.getAttribute("src")) === selectedUrl,
		) ?? null
	);
}

function normalizedImageUrl(value: string | null): string | null {
	if (!value) return null;
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

function clipboardImageDataUrl(source: HTMLImageElement): string | null {
	const src = source.getAttribute("src");
	if (!src) return null;
	if (src.startsWith("data:")) return null;
	const cachedData = cachedClipboardImageData.get(source);
	if (cachedData?.source === src) return cachedData.dataUrl;
	if (!hasLoadedImagePixels(source)) return null;

	try {
		const canvas = document.createElement("canvas");
		canvas.width = source.naturalWidth;
		canvas.height = source.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) return null;
		context.drawImage(source, 0, 0);
		const mimeType = /\.jpe?g(?:$|[?#])/iu.test(src)
			? "image/jpeg"
			: "image/png";
		return canvas.toDataURL(mimeType);
	} catch {
		// Keep the source URL when the platform blocks canvas access.
		return null;
	}
}

function hasLoadedImagePixels(source: HTMLImageElement): boolean {
	return source.complete && source.naturalWidth > 0;
}

function plainTextForWikilinkMarkdown(markdown: string): string | null {
	if (!MARKDOWN_WIKILINK_RE.test(markdown)) return null;

	return withoutSyntheticTerminalNewline(markdown);
}

function withoutSyntheticTerminalNewline(text: string): string {
	return text.replace(/\r?\n$/, "");
}

function plainTextMarkup(text: string): string {
	const paragraph = document.createElement("p");
	const lines = text.split(/\r?\n/);
	lines.forEach((line, index) => {
		if (index > 0) paragraph.append(document.createElement("br"));
		paragraph.append(document.createTextNode(line));
	});
	return Reflect.get(paragraph, "outerHTML") as string;
}

function restoreWikilinkMarkdownFromMarkup(
	markdown: string,
	externalMarkup: string,
	blocknoteMarkup: string,
): string {
	const wikilinks =
		clipboardWikilinksFromMarkup(externalMarkup) ??
		clipboardWikilinksFromMarkup(blocknoteMarkup);
	if (!wikilinks) return markdown;

	return restoreWikilinksInText(markdown, wikilinks);
}

function restoreWikilinksInText(
	text: string,
	wikilinks: ClipboardWikilink[],
): string {
	let restored = text;
	let searchFrom = 0;
	for (const wikilink of wikilinks) {
		const index = restored.indexOf(wikilink.label, searchFrom);
		if (index === -1) continue;

		const replacement = `[[${wikilink.target}]]`;
		restored =
			restored.slice(0, index) +
			replacement +
			restored.slice(index + wikilink.label.length);
		searchFrom = index + replacement.length;
	}

	return restored;
}

function clipboardWikilinksFromMarkup(
	markup: string,
): ClipboardWikilink[] | null {
	if (markup.length === 0) return null;

	const parsed = new DOMParser().parseFromString(markup, "text/html");
	return clipboardWikilinksFromContainer(parsed.body);
}

function clipboardWikilinksFromContainer(
	container: ParentNode,
): ClipboardWikilink[] | null {
	const wikilinks = Array.from(
		container.querySelectorAll<HTMLElement>(CLIPBOARD_WIKILINK_SELECTOR),
	)
		.map(clipboardWikilinkFromElement)
		.filter((wikilink): wikilink is ClipboardWikilink => wikilink !== null);

	return wikilinks.length > 0 ? wikilinks : null;
}

function clipboardWikilinksFromRange(range: Range): ClipboardWikilink[] | null {
	return (
		clipboardWikilinksFromContainer(range.cloneContents()) ??
		closestWikilinkFromRange(range)
	);
}

function closestWikilinkFromRange(range: Range): ClipboardWikilink[] | null {
	const wikilinkElement = nodeElement(
		range.commonAncestorContainer,
	)?.closest<HTMLElement>(CLIPBOARD_WIKILINK_SELECTOR);
	if (!wikilinkElement) return null;

	const wikilink = clipboardWikilinkFromElement(wikilinkElement);
	return wikilink ? [wikilink] : null;
}

function restoredWikilinkPlainText(range: Range, text: string): string | null {
	const wikilinks = clipboardWikilinksFromRange(range);
	return wikilinks ? restoreWikilinksInText(text, wikilinks) : null;
}

function clipboardWikilinkFromElement(
	element: HTMLElement,
): ClipboardWikilink | null {
	const target =
		element.getAttribute("data-target") ??
		element.getAttribute("data-wikilink-target");
	const label = element.textContent;
	if (!target || !label) return null;

	return { label, target };
}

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

function hasSingleActiveRange(
	selection: Selection | null,
): selection is Selection {
	return Boolean(
		selection && selection.rangeCount === 1 && !selection.isCollapsed,
	);
}

function closestCodeBlockInContainer(options: {
	range: Range;
	container: HTMLElement;
}): HTMLElement | null {
	const { range, container } = options;
	const codeBlock = nodeElement(
		range.commonAncestorContainer,
	)?.closest<HTMLElement>(CODE_BLOCK_SELECTOR);

	return codeBlock && container.contains(codeBlock) ? codeBlock : null;
}

function nodeBelongsToElement(node: Node, element: HTMLElement): boolean {
	const elementNode = nodeElement(node);
	return Boolean(elementNode && element.contains(elementNode));
}

function rangeBelongsToElement(range: Range, element: HTMLElement): boolean {
	return (
		nodeBelongsToElement(range.startContainer, element) &&
		nodeBelongsToElement(range.endContainer, element)
	);
}

function selectedCodeBlockRange(options: {
	selection: Selection | null;
	container: HTMLElement;
}): Range | null {
	const { selection, container } = options;
	if (!hasSingleActiveRange(selection)) return null;

	const range = selection.getRangeAt(0);
	const codeBlock = closestCodeBlockInContainer({ range, container });
	if (!codeBlock || !rangeBelongsToElement(range, codeBlock)) return null;

	return range;
}

export function selectedCodeBlockText(options: {
	selection: Selection | null;
	container: HTMLElement;
}): string | null {
	const range = selectedCodeBlockRange(options);
	if (!range) return null;

	const clonedText = range.cloneContents().textContent;
	if (clonedText) return clonedText;
	return options.selection?.toString() ?? "";
}

export function selectedEditorRange(
	selection: Selection | null,
	container: HTMLElement,
): Range | null {
	if (!hasSingleActiveRange(selection)) return null;

	const range = selection.getRangeAt(0);
	return rangeBelongsToElement(range, container) ? range : null;
}

export function selectedEditorPlainText(
	selection: Selection,
	range: Range,
): string | null {
	const text = selection.toString() || range.cloneContents().textContent || "";
	if (text.length === 0) return null;

	return withoutSyntheticTerminalNewline(
		restoredWikilinkPlainText(range, text) ?? text,
	);
}

export function selectedEditorDomHtml(range: Range): string {
	const wrapper = document.createElement("div");
	const selectedContent = range.cloneContents();
	const commonElement = nodeElement(range.commonAncestorContainer);
	const selectedText = selectedContent.textContent || "";
	const wikilinkPlainText =
		selectedText.length > 0
			? restoredWikilinkPlainText(range, selectedText)
			: null;
	if (wikilinkPlainText !== null) {
		return plainTextMarkup(withoutSyntheticTerminalNewline(wikilinkPlainText));
	}

	if (commonElement?.matches(CLIPBOARD_INLINE_FORMAT_SELECTOR)) {
		const inlineWrapper = commonElement.cloneNode(false);
		inlineWrapper.appendChild(selectedContent);
		wrapper.appendChild(inlineWrapper);
		return wrapper.innerHTML;
	}

	wrapper.appendChild(selectedContent);
	return wrapper.innerHTML;
}

export function codeBlockText(codeBlock: HTMLElement): string {
	const codeElement = codeBlock.querySelector<HTMLElement>("pre code");
	return codeElement?.textContent ?? "";
}

export async function cacheClipboardImageForCopy(
	image: HTMLImageElement,
): Promise<void> {
	const source = image.getAttribute("src");
	if (!isCacheableClipboardImage(source, image)) return;
	if (cachedClipboardImageData.get(image)?.source === source) return;
	if (requestedClipboardImageSource.get(image) === source) return;
	requestedClipboardImageSource.set(image, source);

	try {
		const response = await fetch(source, { mode: "cors" });
		if (!response.ok) return;
		const dataUrl = await imageBlobDataUrl(await response.blob());
		if (image.getAttribute("src") === source) {
			cachedClipboardImageData.set(image, { source, dataUrl });
		}
	} catch {
		requestedClipboardImageSource.delete(image);
	}
}

function isCacheableClipboardImage(
	source: string | null,
	image: HTMLImageElement,
): source is string {
	return Boolean(source?.startsWith("asset:") && image.closest(".bn-editor"));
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
