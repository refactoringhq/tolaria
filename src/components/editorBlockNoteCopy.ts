import { cleanHTMLToMarkdown, selectedFragmentToHTML } from "@blocknote/core";
import type { useCreateBlockNote } from "@blocknote/react";
import { compactMarkdown } from "../utils/compact-markdown";
import { portableAttachmentPathFromAnyAssetUrl } from "../utils/vaultAttachments";
import {
	portableClipboardHtml,
	type SelectedEditorClipboardContents,
} from "./editorRichCopy";

type CopyEditor = ReturnType<typeof useCreateBlockNote>;

const WIKILINK_SELECTOR = '[data-inline-content-type="wikilink"][data-target]';

function parsedBody(html: string): HTMLElement {
	return new DOMParser().parseFromString(html, "text/html").body;
}

function htmlFragment(html: string): DocumentFragment {
	const fragment = document.createDocumentFragment();
	fragment.append(...Array.from(parsedBody(html).childNodes));
	return fragment;
}

function unwrap(element: Element): void {
	element.replaceWith(...Array.from(element.childNodes));
}

function checkboxMark(checkbox: Element): string {
	return checkbox.hasAttribute("checked") ? "☑ " : "☐ ";
}

function listFriendlyMarkup(fragment: DocumentFragment): DocumentFragment {
	fragment
		.querySelectorAll('li > input[type="checkbox"]')
		.forEach((checkbox) => {
			checkbox.replaceWith(checkboxMark(checkbox));
		});
	fragment.querySelectorAll("li > p").forEach(unwrap);
	return fragment;
}

function markdownImage(image: HTMLImageElement): void {
	const source = image.getAttribute("src") ?? "";
	const path = portableAttachmentPathFromAnyAssetUrl({ url: source });
	if (path) image.setAttribute("src", path);
	else if (source.startsWith("data:")) image.replaceWith(image.alt);
}

/** A wikilink target is one line with no brackets, so it can't break out of `[[…]]`. */
const WIKILINK_TARGET = /^[^[\]\r\n]+$/;

function markdownText(externalHtml: string): string {
	const body = parsedBody(externalHtml);
	const wikilinks: string[] = [];
	body.querySelectorAll(WIKILINK_SELECTOR).forEach((wikilink) => {
		const target = wikilink.getAttribute("data-target") ?? "";
		if (!WIKILINK_TARGET.test(target)) return;
		wikilinks.push(`[[${target}]]`);
		wikilink.replaceWith(`TOLARIAWIKILINK${wikilinks.length - 1}X`);
	});
	body.querySelectorAll("img").forEach(markdownImage);
	return compactMarkdown(cleanHTMLToMarkdown(body.innerHTML))
		.replace(/TOLARIAWIKILINK(\d+)X/g, (_match, index: string) => {
			return wikilinks[Number(index)] ?? "";
		})
		.trim();
}

/**
 * Serializes the editor selection the way BlockNote does (real list markup
 * and Markdown), then makes the markup portable for other apps (TOL-683).
 */
export function selectedBlockNoteClipboardContents(
	editor: CopyEditor,
	container: HTMLElement,
): SelectedEditorClipboardContents | null {
	const view = editor.prosemirrorView;
	if (!view || view.state.selection.empty) return null;
	const { externalHTML } = selectedFragmentToHTML(view, editor);
	const portable = portableClipboardHtml(
		listFriendlyMarkup(htmlFragment(externalHTML)),
		container,
	);
	if (!portable) return null;
	return { ...portable, text: markdownText(externalHTML) };
}
