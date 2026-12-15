import type {
	HtmlSnippet,
	InlineMarkdownSpan,
	InlineMarkdownTokenReader,
	MarkdownLine,
	PlainText,
} from "./mobileDocumentContent.types";
import { escapeAttribute, escapeHtml } from "./mobileHtmlEncoding";
import { readMobileInlineMathAt } from "./mobileInlineMath";
import {
	type MobileMarkdownImage,
	readMobileMarkdownImageAt,
} from "./mobileMarkdownImage";
import { linkifyInlineMarkdown } from "./mobileMarkdownLinkHtml";

const LETTER_OR_NUMBER_PATTERN = /[\p{L}\p{N}]/u;
const WHITESPACE_PATTERN = /\s/u;

export function inlineMarkdownToHtml(
	markdown: MarkdownLine,
	options: { allowBreakTags?: boolean } = {},
): string {
	const codeSpans: string[] = [];
	const escapedMarkdownChars: string[] = [];
	const inlineImageSpans: string[] = [];
	const inlineMathSpans: string[] = [];
	const linkTags: string[] = [];
	const markdownWithoutCodeSpans = markdown.replace(
		/`([^`]+)`/g,
		(_match, code: PlainText) => {
			const token = codeSpanToken(codeSpans.length);
			codeSpans.push(`<code>${escapeHtml(code)}</code>`);
			return token;
		},
	);
	const markdownWithoutInlineImages = inlineMarkdownTokens(
		markdownWithoutCodeSpans,
		inlineImageSpans,
		inlineImageToken,
		readInlineImageMarkdownSpan,
	);
	const protectedMarkdown = markdownWithoutInlineImages.replace(
		/\\([\\`*_[\]{}()#+\-.!|<>~])/g,
		(_match, char: PlainText) => {
			const token = escapedMarkdownToken(escapedMarkdownChars.length);
			escapedMarkdownChars.push(escapeHtml(char));
			return token;
		},
	);
	const markdownWithoutInlineMath = inlineMarkdownTokens(
		protectedMarkdown,
		inlineMathSpans,
		inlineMathToken,
		readInlineMathMarkdownSpan,
	);
	const markdownWithInlineBreaks = preserveInlineBreakTags(
		markdownWithoutInlineMath,
		escapedMarkdownChars,
		options.allowBreakTags,
	);
	const escapedMarkdown = escapeHtml(markdownWithInlineBreaks);
	const linkedMarkdown = protectLinkTags(
		linkifyInlineMarkdown(escapedMarkdown),
		linkTags,
	);

	const formattedWithAsterisks = linkedMarkdown
		.replace(/==([^=]+)==/g, "<mark>$1</mark>")
		.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
		.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
	const formattedWithStrongUnderscores = replaceUnderscoreEmphasis(
		formattedWithAsterisks,
		"__",
		"strong",
	);
	const formattedWithItalicAsterisks = formattedWithStrongUnderscores.replace(
		/\*([^*]+)\*/g,
		"<em>$1</em>",
	);
	const html = replaceUnderscoreEmphasis(
		formattedWithItalicAsterisks,
		"_",
		"em",
	).replace(/~~([^~]+)~~/g, "<s>$1</s>");

	return restoreMarkdownTokens({
		html: restoreInlineTokens(html, linkTags, linkTagToken),
		inlineMathSpans,
		inlineImageSpans,
		codeSpans,
		escapedMarkdownChars,
	});
}

function protectLinkTags(
	html: HtmlSnippet,
	linkTags: HtmlSnippet[],
): HtmlSnippet {
	return html.replace(/<a\s[^>]+>|<\/a>/g, (tag) => {
		const token = linkTagToken(linkTags.length);
		linkTags.push(tag);
		return token;
	});
}

function linkTagToken(index: number): string {
	return `\u0000LINKTAG${index}\u0000`;
}

export function isIntrawordUnderscoreRun(
	text: string,
	offset: number,
	length: number,
): boolean {
	return (
		isLetterOrNumber(codePointBefore(text, offset)) &&
		isLetterOrNumber(codePointAt(text, offset + length))
	);
}

function isLetterOrNumber(char: string | undefined): boolean {
	return char !== undefined && LETTER_OR_NUMBER_PATTERN.test(char);
}

function isWhitespace(char: string | undefined): boolean {
	return char !== undefined && WHITESPACE_PATTERN.test(char);
}

function codePointBefore(text: string, index: number): string | undefined {
	if (index <= 0) return undefined;
	const codeUnit = text.charCodeAt(index - 1);
	if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff && index >= 2) {
		return text.slice(index - 2, index);
	}
	return text.charAt(index - 1);
}

function codePointAt(text: string, index: number): string | undefined {
	if (index >= text.length) return undefined;
	const point = text.codePointAt(index);
	return point === undefined ? undefined : String.fromCodePoint(point);
}

function canOpenUnderscoreEmphasis(
	text: string,
	index: number,
	markerLength: number,
): boolean {
	const prev = codePointBefore(text, index);
	const next = codePointAt(text, index + markerLength);
	if (prev === "_" || isLetterOrNumber(prev)) return false;
	return next !== undefined && next !== "_" && !isWhitespace(next);
}

function canCloseUnderscoreEmphasis(
	text: string,
	index: number,
	markerLength: number,
): boolean {
	const prev = codePointBefore(text, index);
	const next = codePointAt(text, index + markerLength);
	if (next === "_" || isLetterOrNumber(next)) return false;
	return prev !== undefined && prev !== "_" && !isWhitespace(prev);
}

function findUnderscoreEmphasisClose(
	text: string,
	startIndex: number,
	marker: string,
): number {
	let cursor = startIndex + marker.length;
	while (cursor <= text.length - marker.length) {
		const candidate = text.indexOf(marker, cursor);
		if (candidate === -1) return -1;
		if (
			candidate > startIndex + marker.length &&
			canCloseUnderscoreEmphasis(text, candidate, marker.length)
		) {
			return candidate;
		}
		cursor = candidate + 1;
	}
	return -1;
}

function replaceUnderscoreEmphasis(
	text: string,
	marker: "_" | "__",
	tag: "em" | "strong",
): string {
	let result = "";
	let cursor = 0;

	while (cursor < text.length) {
		if (
			text.startsWith(marker, cursor) &&
			canOpenUnderscoreEmphasis(text, cursor, marker.length)
		) {
			const closeIndex = findUnderscoreEmphasisClose(text, cursor, marker);
			if (closeIndex !== -1) {
				const inner = text.slice(cursor + marker.length, closeIndex);
				result += `<${tag}>${inner}</${tag}>`;
				cursor = closeIndex + marker.length;
				continue;
			}
			result += marker;
			cursor += marker.length;
			continue;
		}
		result += text.charAt(cursor);
		cursor += 1;
	}

	return result;
}

function restoreMarkdownTokens(tokens: {
	html: HtmlSnippet;
	inlineMathSpans: HtmlSnippet[];
	inlineImageSpans: HtmlSnippet[];
	codeSpans: HtmlSnippet[];
	escapedMarkdownChars: HtmlSnippet[];
}): HtmlSnippet {
	const {
		html,
		inlineMathSpans,
		inlineImageSpans,
		codeSpans,
		escapedMarkdownChars,
	} = tokens;
	return restoreEscapedMarkdownTokens(
		restoreCodeSpanTokens(
			restoreInlineImageTokens(
				restoreInlineMathTokens(html, inlineMathSpans),
				inlineImageSpans,
			),
			codeSpans,
		),
		escapedMarkdownChars,
	);
}

function preserveInlineBreakTags(
	markdown: MarkdownLine,
	protectedTokens: HtmlSnippet[],
	allowed: boolean | undefined,
): MarkdownLine {
	if (!allowed) return markdown;

	return markdown.replace(/<br\s*\/?>/giu, (tag) => {
		const token = escapedMarkdownToken(protectedTokens.length);
		protectedTokens.push(tag);
		return token;
	});
}

export function inlineMarkdownTokens(
	markdown: MarkdownLine,
	spans: HtmlSnippet[],
	tokenForIndex: (index: number) => string,
	readSpan: InlineMarkdownTokenReader,
): MarkdownLine {
	let result = "";
	let index = 0;

	while (index < markdown.length) {
		const span = readSpan(markdown, index);
		if (!span) {
			result += markdown.charAt(index);
			index += 1;
			continue;
		}

		const token = tokenForIndex(spans.length);
		spans.push(span.html);
		result += token;
		index = span.endIndex;
	}

	return result;
}

export function readInlineImageMarkdownSpan(
	markdown: MarkdownLine,
	index: number,
): InlineMarkdownSpan | null {
	const image = isEscapedInlineImageStart(markdown, index)
		? null
		: readMobileMarkdownImageAt(markdown, index);
	return image
		? { endIndex: image.endIndex, html: inlineImageHtml(image.image) }
		: null;
}

export function isEscapedInlineImageStart(
	markdown: MarkdownLine,
	index: number,
): boolean {
	return markdown[index] === "!" && index > 0 && markdown[index - 1] === "\\";
}

export function inlineImageHtml(image: MobileMarkdownImage): HtmlSnippet {
	const title = image.title ? ` title="${escapeAttribute(image.title)}"` : "";
	return `<img src="${escapeAttribute(image.src)}" alt="${escapeAttribute(image.alt)}"${title}>`;
}

export function readInlineMathMarkdownSpan(
	markdown: MarkdownLine,
	index: number,
): InlineMarkdownSpan | null {
	const math = readMobileInlineMathAt({ index, text: markdown });
	return math
		? { endIndex: math.end + 1, html: inlineMathHtml(math.latex) }
		: null;
}

export function inlineMathHtml(latex: PlainText): HtmlSnippet {
	const escapedLatex = escapeAttribute(latex);
	return `<span class="math math--inline" data-latex="${escapedLatex}" data-type="mathInline">$${escapeHtml(latex)}$</span>`;
}

export function codeSpanToken(index: number): string {
	return `\u0000CODESPAN${index}\u0000`;
}

export function escapedMarkdownToken(index: number): string {
	return `\u0000ESCAPEDMARKDOWN${index}\u0000`;
}

export function inlineMathToken(index: number): string {
	return `\u0000INLINEMATH${index}\u0000`;
}

export function inlineImageToken(index: number): string {
	return `\u0000INLINEIMAGE${index}\u0000`;
}

export function restoreCodeSpanTokens(
	html: HtmlSnippet,
	codeSpans: HtmlSnippet[],
): HtmlSnippet {
	return restoreInlineTokens(html, codeSpans, codeSpanToken);
}

export function restoreEscapedMarkdownTokens(
	html: HtmlSnippet,
	escapedMarkdownChars: HtmlSnippet[],
): HtmlSnippet {
	return restoreInlineTokens(html, escapedMarkdownChars, escapedMarkdownToken);
}

export function restoreInlineMathTokens(
	html: HtmlSnippet,
	spans: HtmlSnippet[],
): HtmlSnippet {
	return restoreInlineTokens(html, spans, inlineMathToken);
}

export function restoreInlineImageTokens(
	html: HtmlSnippet,
	spans: HtmlSnippet[],
): HtmlSnippet {
	return restoreInlineTokens(html, spans, inlineImageToken);
}

function restoreInlineTokens(
	html: HtmlSnippet,
	spans: HtmlSnippet[],
	tokenForIndex: (index: number) => string,
): HtmlSnippet {
	return spans.reduce(
		(current, span, index) => current.replaceAll(tokenForIndex(index), span),
		html,
	);
}
