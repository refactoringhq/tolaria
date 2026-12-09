/** Heading links inside wikilinks: `[[Note#Heading]]`, `[[Note#Heading|Label]]`, `[[#Heading]]`. */

import { stripInlineMarkdown } from "./inlineMarkdown";
import { advanceMarkdownFence, type MarkdownFence } from "./markdownFences";
import { splitFrontmatter } from "./wikilinks";

export type HeadingText = string;
export type HeadingKey = string;
export type HeadingLinkTarget = string;
export type MarkdownSource = string;
type MarkdownLine = string;

export interface WikilinkHeadingParts {
	noteTarget: HeadingLinkTarget;
	heading: HeadingText | null;
}

export interface HeadingRename {
	from: HeadingText;
	to: HeadingText;
}

export interface HeadingLinkRewrite extends HeadingRename {
	content: MarkdownSource;
	isTargetNote: (noteTarget: HeadingLinkTarget) => boolean;
	/** Splits a link target; pass a vault-aware one so a `#` in a note title wins. */
	splitTarget?: (target: HeadingLinkTarget) => WikilinkHeadingParts;
}

const ATX_HEADING_OPENING_RE = /^ {0,3}#{1,6}\s+/u;
const CLOSING_HASHES_RE = /#+$/u;
const WIKILINK_RE = /\[\[([^\]]*)\]\]/gu;
const WIKILINK_UNSAFE_CHARS_RE = /[#|^[\]]/gu;

/** Split a wikilink target into its note part and its optional heading. */
export function splitWikilinkHeading(
	target: HeadingLinkTarget,
): WikilinkHeadingParts {
	const withoutLabel = target.split("|")[0] ?? "";
	const hashIndex = withoutLabel.indexOf("#");
	if (hashIndex === -1) return { noteTarget: withoutLabel, heading: null };

	const heading = withoutLabel.slice(hashIndex + 1).trim();
	return {
		noteTarget: withoutLabel.slice(0, hashIndex),
		heading: heading || null,
	};
}

/** Comparison key for headings: case, punctuation, emoji and spacing do not matter. */
export function headingLinkKey(text: HeadingText): HeadingKey {
	const key = text
		.trim()
		.toLowerCase()
		.replace(/[^\p{Letter}\p{Number}\s-]/gu, "")
		.replace(/[\s-]+/gu, "-")
		.replace(/^-|-$/gu, "");
	return key || text.trim();
}

/** The plain text a heading link uses for a Markdown heading. */
export function headingLinkText(markdownHeading: MarkdownSource): HeadingText {
	return stripInlineMarkdown(markdownHeading)
		.replace(WIKILINK_UNSAFE_CHARS_RE, " ")
		.replace(/\s+/gu, " ")
		.trim();
}

/** Drop an ATX closing sequence (` ##`); hashes glued to the text stay. */
function withoutClosingHashes(text: MarkdownLine): MarkdownLine {
	const trimmed = text.trimEnd();
	const stripped = trimmed.replace(CLOSING_HASHES_RE, "");
	const isClosingSequence = stripped !== trimmed && /\s$/u.test(stripped);
	return isClosingSequence ? stripped.trimEnd() : trimmed;
}

function headingFromLine(line: MarkdownLine): HeadingText | null {
	const opening = ATX_HEADING_OPENING_RE.exec(line);
	if (!opening) return null;
	const text = headingLinkText(
		withoutClosingHashes(line.slice(opening[0].length)),
	);
	return text || null;
}

/** List the heading texts of a Markdown note, in document order. */
export function extractMarkdownHeadings(
	markdown: MarkdownSource,
): HeadingText[] {
	const headings: HeadingText[] = [];
	let fence: MarkdownFence | null = null;
	const [, body] = splitFrontmatter(markdown);

	for (const line of body.split(/\r?\n/u)) {
		const nextFence = advanceMarkdownFence(line, fence);
		const insideCode = fence !== null || nextFence !== null;
		fence = nextFence;
		const heading = insideCode ? null : headingFromLine(line);
		if (heading) headings.push(heading);
	}
	return headings;
}

/** Find the first heading that a heading link points to. */
export function findHeading(
	headings: readonly HeadingText[],
	heading: HeadingText,
): HeadingText | undefined {
	const key = headingLinkKey(heading);
	return headings.find((candidate) => headingLinkKey(candidate) === key);
}

export function formatHeadingLinkTarget(
	noteTarget: HeadingLinkTarget,
	heading: HeadingText,
): HeadingLinkTarget {
	return `${noteTarget}#${heading}`;
}

function changedHeadingIndexes(
	previousKeys: HeadingKey[],
	nextKeys: HeadingKey[],
): number[] {
	return previousKeys.flatMap((key, index) =>
		key === nextKeys.at(index) ? [] : [index],
	);
}

/** Detect one heading whose text changed in place between two saves of a note. */
export function detectHeadingRename(
	previous: readonly HeadingText[],
	next: readonly HeadingText[],
): HeadingRename | null {
	if (previous.length !== next.length) return null;

	const previousKeys = previous.map(headingLinkKey);
	const nextKeys = next.map(headingLinkKey);
	const changed = changedHeadingIndexes(previousKeys, nextKeys);
	if (changed.length !== 1) return null;

	const index = changed.at(0) ?? 0;
	const from = previous.at(index) ?? "";
	const to = next.at(index) ?? "";
	const stillPresent = nextKeys.includes(headingLinkKey(from));
	const alreadyPresent = previousKeys.includes(headingLinkKey(to));
	return stillPresent || alreadyPresent ? null : { from, to };
}

function rewriteHeadingLinksInLine(
	line: MarkdownLine,
	rewrite: HeadingLinkRewrite,
): MarkdownLine {
	const fromKey = headingLinkKey(rewrite.from);
	const splitTarget = rewrite.splitTarget ?? splitWikilinkHeading;
	return line.replace(
		WIKILINK_RE,
		(link: MarkdownLine, inner: MarkdownLine) => {
			const labelStart = inner.indexOf("|");
			const target = labelStart === -1 ? inner : inner.slice(0, labelStart);
			const label = labelStart === -1 ? "" : inner.slice(labelStart);
			const { noteTarget, heading } = splitTarget(target);
			const isRenamedHeading =
				heading !== null && headingLinkKey(heading) === fromKey;
			if (!isRenamedHeading || !rewrite.isTargetNote(noteTarget)) return link;
			return `[[${formatHeadingLinkTarget(noteTarget, rewrite.to)}${label}]]`;
		},
	);
}

/** Point every link to the renamed heading of the target note at its new text. */
export function rewriteHeadingLinks(
	rewrite: HeadingLinkRewrite,
): MarkdownSource {
	let fence: MarkdownFence | null = null;
	return rewrite.content
		.split("\n")
		.map((line) => {
			const nextFence = advanceMarkdownFence(line, fence);
			const insideCode = fence !== null || nextFence !== null;
			fence = nextFence;
			return insideCode ? line : rewriteHeadingLinksInLine(line, rewrite);
		})
		.join("\n");
}
