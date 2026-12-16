import type { ResolvedPos } from "@tiptap/pm/model";
import {
	type EditorState,
	TextSelection,
	type Transaction,
} from "@tiptap/pm/state";

const WIKILINK_NODE_TYPE = "wikilink";
const WIKILINK_OPEN = "[[";
const LEAF_PLACEHOLDER = "\uFFFC";
const LABEL_SEPARATOR = "|";

/** A wikilink that ends right where the collapsed cursor sits. */
export interface WikilinkBeforeCursor {
	pos: number;
	target: string;
}

/** Rewrites the target of the link the user picked. */
export type WikilinkTargetFormatter = (pickedTarget: string) => string;

/** What the paragraph looked like when the user started editing a wikilink. */
export interface WikilinkEditSession {
	afterText: string;
	beforeText: string;
	from: number;
	target: string;
}

export function findWikilinkBeforeCursor(
	state: EditorState,
): WikilinkBeforeCursor | null {
	const { selection } = state;
	if (!selection.empty) return null;

	const node = selection.$from.nodeBefore;
	if (node?.type.name !== WIKILINK_NODE_TYPE) return null;

	const target: unknown = node.attrs.target;
	if (typeof target !== "string" || target.length === 0) return null;
	return { pos: selection.from - node.nodeSize, target };
}

/** Finds a wikilink touching a collapsed cursor for keyboard editing. */
export function findWikilinkAtCursor(
	state: EditorState,
): WikilinkBeforeCursor | null {
	const { selection } = state;
	if (!selection.empty) return null;
	const $cursor = selection.$from;
	const node = [$cursor.nodeAfter, $cursor.nodeBefore].find(
		(candidate) => candidate?.type.name === WIKILINK_NODE_TYPE,
	);
	if (!node) return null;
	const target: unknown = node.attrs.target;
	if (typeof target !== "string" || target.length === 0) return null;
	return {
		pos:
			node === $cursor.nodeAfter
				? selection.from
				: selection.from - node.nodeSize,
		target,
	};
}

function textBefore($pos: ResolvedPos): string {
	return $pos.parent.textBetween(0, $pos.parentOffset, "", LEAF_PLACEHOLDER);
}

function textAfter($pos: ResolvedPos): string {
	return $pos.parent.textBetween(
		$pos.parentOffset,
		$pos.parent.content.size,
		"",
		LEAF_PLACEHOLDER,
	);
}

export function createWikilinkEditSession(
	state: EditorState,
	link: WikilinkBeforeCursor,
): WikilinkEditSession {
	return {
		afterText: textAfter(state.doc.resolve(link.pos + 1)),
		beforeText: textBefore(state.doc.resolve(link.pos)),
		from: link.pos,
		target: link.target,
	};
}

/** Removes the wikilink so the `[[` note picker can be opened in its place. */
export function removeWikilinkForEdit(
	state: EditorState,
	link: WikilinkBeforeCursor,
): Transaction {
	const tr = state.tr.delete(link.pos, link.pos + 1);
	return tr.setSelection(TextSelection.create(tr.doc, link.pos));
}

/** Types the old target, without its `|label`, after the `[[` trigger so the picker starts filtered on it. */
export function insertWikilinkEditQuery(
	state: EditorState,
	target: string,
): Transaction {
	const [query = ""] = target.split(LABEL_SEPARATOR);
	return state.tr.insertText(query).scrollIntoView();
}

function paragraphTextFrom(state: EditorState, from: number): string | null {
	if (from > state.doc.content.size) return null;

	const $from = state.doc.resolve(from);
	return $from.parent.isTextblock ? textAfter($from) : null;
}

/** False once the editor shows another note, so a late settle never touches it. */
function isSameParagraph(
	state: EditorState,
	session: WikilinkEditSession,
): boolean {
	if (session.from > state.doc.content.size) return false;

	const $from = state.doc.resolve(session.from);
	return $from.parent.isTextblock && textBefore($from) === session.beforeText;
}

/** Replaces the edit text up to `end` with the original link, keeping a cursor the user moved elsewhere. */
function putOriginalLinkBack(
	state: EditorState,
	session: WikilinkEditSession,
	end: number,
): Transaction | null {
	const node = state.schema.nodes.wikilink?.create({
		target: session.target,
	});
	if (!node) return null;

	const cursor = state.selection.from;
	const cursorInEdit = cursor >= session.from && cursor <= end;
	const tr = state.tr.replaceWith(session.from, end, node);
	return cursorInEdit
		? tr.setSelection(
				TextSelection.create(tr.doc, session.from + node.nodeSize),
			)
		: tr;
}

/** Where the `[[query` text of a cancelled edit ends, while the rest of the paragraph is intact. */
function cancelledEditEnd(
	state: EditorState,
	session: WikilinkEditSession,
): number | null {
	const text = paragraphTextFrom(state, session.from);
	if (!text?.startsWith(WIKILINK_OPEN) || !text.endsWith(session.afterText))
		return null;

	const editText = text.slice(0, text.length - session.afterText.length);
	if (editText.length < WIKILINK_OPEN.length) return null;
	if (editText.includes(LEAF_PLACEHOLDER)) return null;
	return session.from + editText.length;
}

function restoreCancelledWikilink(
	state: EditorState,
	session: WikilinkEditSession,
): Transaction | null {
	const end = cancelledEditEnd(state, session);
	return end === null ? null : putOriginalLinkBack(state, session, end);
}

function hasDoubledSpaceAfterPickedLink(
	state: EditorState,
	session: WikilinkEditSession,
): boolean {
	return (
		session.afterText.startsWith(" ") &&
		paragraphTextFrom(state, session.from + 1) === ` ${session.afterText}`
	);
}

function isPickedWikilinkInPlace(
	state: EditorState,
	session: WikilinkEditSession,
): boolean {
	const after = paragraphTextFrom(state, session.from + 1);
	return after === session.afterText || after === ` ${session.afterText}`;
}

function tidyPickedWikilink(
	state: EditorState,
	session: WikilinkEditSession,
	formatTarget: WikilinkTargetFormatter,
): Transaction | null {
	const node = state.doc.nodeAt(session.from);
	if (node?.type.name !== WIKILINK_NODE_TYPE) return null;
	if (!isPickedWikilinkInPlace(state, session)) return null;

	const tr = state.tr;
	if (hasDoubledSpaceAfterPickedLink(state, session))
		tr.delete(session.from + 1, session.from + 2);
	const target = formatTarget(String(node.attrs.target));
	if (target !== node.attrs.target)
		tr.setNodeMarkup(session.from, undefined, { ...node.attrs, target });
	return tr.docChanged ? tr : null;
}

/**
 * Runs once the note picker closes. A cancelled edit puts the original link back,
 * even after the query was changed;
 * a picked note keeps the single space that followed the old link, and
 * `formatTarget` can rewrite its target (for example into the old link's form).
 */
export function settleWikilinkEdit(
	state: EditorState,
	session: WikilinkEditSession,
	formatTarget: WikilinkTargetFormatter = (target) => target,
): Transaction | null {
	if (!isSameParagraph(state, session)) return null;
	return (
		restoreCancelledWikilink(state, session) ??
		tidyPickedWikilink(state, session, formatTarget)
	);
}

/** Puts the original link back right away when the note picker did not open for the edit. */
export function abandonWikilinkEdit(
	state: EditorState,
	session: WikilinkEditSession,
): Transaction | null {
	const { selection } = state;
	if (!selection.empty || selection.from < session.from) return null;
	if (!isSameParagraph(state, session)) return null;
	if (!selection.$from.sameParent(state.doc.resolve(session.from))) return null;
	return putOriginalLinkBack(state, session, selection.from);
}
