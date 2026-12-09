import { useEffect } from "react";
import {
	type HeadingRevealRequest,
	registerHeadingRevealer,
	requestHeadingReveal,
} from "../utils/wikilinkHeadingNavigation";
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
// The editor can remount right after a note opens; a reveal younger than this
// is handed to the next editor instead of being lost.
const REVEAL_HANDOFF_MS = 2000;

interface ActiveReveal {
	cancel: () => void;
	request: HeadingRevealRequest;
	startedAt: number;
}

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

/** Reveal a heading after the editor settles, retrying briefly while a large note is still being mounted. */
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
	timer = setTimeout(attempt, 0);
	return () => {
		if (timer !== null) clearTimeout(timer);
	};
}

function handOffActiveReveal(active: ActiveReveal | null) {
	if (!active) return;
	active.cancel();
	if (Date.now() - active.startedAt < REVEAL_HANDOFF_MS)
		requestHeadingReveal(active.request);
}

/** Let heading links (`[[Note#Heading]]`) reveal their heading in this editor. */
export function useWikilinkHeadingReveal(editor: HeadingRevealEditor) {
	useEffect(() => {
		let active: ActiveReveal | null = null;
		const unregister = registerHeadingRevealer((request) => {
			active?.cancel();
			active = {
				cancel: revealHeadingWhenReady(editor, request.heading),
				request,
				startedAt: Date.now(),
			};
		});
		return () => {
			unregister();
			handOffActiveReveal(active);
		};
	}, [editor]);
}
