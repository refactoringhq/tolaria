import { useEffect } from "react";
import { registerHeadingRevealer } from "../utils/wikilinkHeadingNavigation";
import { headingLinkKey } from "../utils/wikilinkHeadings";
import type { TolariaBlockNoteEditor } from "./tolariaBlockNoteDom";
import { keepBlockVisibleOutsideCollapsedSection } from "./tolariaCollapsedSections";

type InlineItem = { content?: unknown; text?: unknown; type?: unknown };
type RevealBlock = {
	children?: unknown;
	content?: unknown;
	id?: unknown;
	type?: unknown;
};

export interface HeadingRevealEditor {
	document: unknown[];
	domElement?: HTMLElement | null;
	focus?: () => void;
	setTextCursorPosition?: (
		blockId: string,
		placement?: "start" | "end",
	) => void;
}

const REVEAL_RETRY_MS = 50;
const REVEAL_MAX_ATTEMPTS = 40;

function inlineItemText(item: InlineItem): string {
	if (typeof item.text === "string") return item.text;
	return Array.isArray(item.content) ? inlineText(item.content) : "";
}

function inlineText(content: unknown[]): string {
	return content.map((item) => inlineItemText(item as InlineItem)).join("");
}

function blockText(block: RevealBlock): string {
	return Array.isArray(block.content) ? inlineText(block.content) : "";
}

function childBlocks(block: RevealBlock): unknown[] {
	return Array.isArray(block.children) ? block.children : [];
}

function headingMatches(
	block: RevealBlock,
	key: string,
): block is RevealBlock & { id: string } {
	return (
		block.type === "heading" &&
		typeof block.id === "string" &&
		headingLinkKey(blockText(block)) === key
	);
}

function findHeadingBlockIn(blocks: unknown[], key: string): string | null {
	for (const candidate of blocks) {
		const block = candidate as RevealBlock;
		if (headingMatches(block, key)) return block.id;
		const nested = findHeadingBlockIn(childBlocks(block), key);
		if (nested) return nested;
	}
	return null;
}

/** Find the first heading block whose text matches a heading link. */
export function findHeadingBlockId(
	blocks: unknown[],
	heading: string,
): string | null {
	return findHeadingBlockIn(blocks, headingLinkKey(heading));
}

function cssAttributeValue(value: string): string {
	return typeof CSS !== "undefined" && typeof CSS.escape === "function"
		? CSS.escape(value)
		: value.replace(/["\\]/g, "\\$&");
}

function revealHeadingBlock(editor: HeadingRevealEditor, blockId: string) {
	keepBlockVisibleOutsideCollapsedSection(
		editor as unknown as TolariaBlockNoteEditor,
		blockId,
	);
	try {
		editor.setTextCursorPosition?.(blockId, "start");
	} catch {
		// BlockNote can transiently reject selection while a note swap settles.
	}
	editor.focus?.();
	editor.domElement
		?.querySelector<HTMLElement>(`[data-id="${cssAttributeValue(blockId)}"]`)
		?.scrollIntoView({ block: "start" });
}

/** Reveal a heading, retrying briefly while a large note is still being mounted. */
export function revealHeadingWhenReady(
	editor: HeadingRevealEditor,
	heading: string,
): () => void {
	let attempts = 0;
	let timer: ReturnType<typeof setTimeout> | null = null;
	const attempt = () => {
		timer = null;
		const blockId = findHeadingBlockId(editor.document, heading);
		if (blockId) {
			revealHeadingBlock(editor, blockId);
			return;
		}
		attempts += 1;
		if (attempts < REVEAL_MAX_ATTEMPTS)
			timer = setTimeout(attempt, REVEAL_RETRY_MS);
	};
	attempt();
	return () => {
		if (timer !== null) clearTimeout(timer);
	};
}

/** Let heading links (`[[Note#Heading]]`) reveal their heading in this editor. */
export function useWikilinkHeadingReveal(editor: HeadingRevealEditor) {
	useEffect(() => {
		let cancelReveal: (() => void) | null = null;
		const unregister = registerHeadingRevealer((heading) => {
			cancelReveal?.();
			cancelReveal = revealHeadingWhenReady(editor, heading);
		});
		return () => {
			unregister();
			cancelReveal?.();
		};
	}, [editor]);
}
