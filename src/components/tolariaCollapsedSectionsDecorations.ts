import { createExtension } from "@blocknote/core";
import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import {
	type EditorState,
	Plugin,
	PluginKey,
	type Transaction,
} from "@tiptap/pm/state";
import { ReplaceStep } from "@tiptap/pm/transform";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

// TOL-689: blocks inside a folded section carry this attribute, hidden by one rule of the
// collapsed-sections stylesheet. One selector per hidden block made every restyle of the note
// match each block against all of them: about 2 s per key in a 2,500-block note on WebKitGTK.
export const COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE = "data-tolaria-collapsed-hidden";

export const COLLAPSED_HEADING_ATTRIBUTE = "data-tolaria-collapsed-heading";

type FoldIds = {
	hiddenBlockIds: ReadonlySet<string>;
	collapsedHeadingIds: ReadonlySet<string>;
};

type CollapsedHiddenBlocksState = FoldIds & {
	decorations: DecorationSet;
	structureVersion: number;
};

type CollapsedSectionsView = Pick<EditorView, "dispatch" | "state"> & {
	isDestroyed?: boolean;
};

const collapsedSectionsPluginKey = new PluginKey<CollapsedHiddenBlocksState>(
	"tolariaCollapsedSections",
);
const EMPTY_STATE: CollapsedHiddenBlocksState = {
	decorations: DecorationSet.empty,
	hiddenBlockIds: new Set(),
	collapsedHeadingIds: new Set(),
	structureVersion: 0,
};

function foldAttribute(node: ProsemirrorNode, ids: FoldIds) {
	const id = (node.attrs as Record<string, unknown>).id;
	if (!node.type.isInGroup("bnBlock") || typeof id !== "string")
		return undefined;
	if (ids.hiddenBlockIds.has(id)) return COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE;
	return ids.collapsedHeadingIds.has(id)
		? COLLAPSED_HEADING_ATTRIBUTE
		: undefined;
}

function hasFolds(ids: FoldIds) {
	return ids.hiddenBlockIds.size > 0 || ids.collapsedHeadingIds.size > 0;
}

function foldDecorations(doc: ProsemirrorNode, ids: FoldIds) {
	if (!hasFolds(ids)) return DecorationSet.empty;
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		const attribute = foldAttribute(node, ids);
		if (attribute)
			decorations.push(
				Decoration.node(position, position + node.nodeSize, {
					[attribute]: "",
				}),
			);
		return !node.isTextblock;
	});
	return DecorationSet.create(doc, decorations);
}

// Only a closed replacement inside one text block is guaranteed to leave fold boundaries
// intact. Check each step against its own input document, including multi-step pastes.
function editsInlineContent(transaction: Transaction) {
	return transaction.steps.every((step, index) => {
		if (!(step instanceof ReplaceStep)) return false;
		if (step.slice.openStart || step.slice.openEnd) return false;
		const start = transaction.docs.at(index)?.resolve(step.from);
		return start?.parent.isTextblock && step.to <= start.end();
	});
}

function nextCollapsedHiddenBlocksState(
	transaction: Transaction,
	previous: CollapsedHiddenBlocksState,
) {
	const ids = transaction.getMeta(collapsedSectionsPluginKey) as
		| FoldIds
		| undefined;
	if (ids)
		return {
			...previous,
			...ids,
			decorations: foldDecorations(transaction.doc, ids),
		};
	if (!transaction.docChanged || !hasFolds(previous)) return previous;
	if (editsInlineContent(transaction)) {
		return {
			...previous,
			decorations: previous.decorations.map(
				transaction.mapping,
				transaction.doc,
			),
		};
	}

	// Mapping drops node decorations when a replacement reuses the same block id.
	// Restore those immediately, then let the renderer check for changed boundaries.
	return {
		...previous,
		decorations: foldDecorations(transaction.doc, previous),
		structureVersion: previous.structureVersion + 1,
	};
}

export function collapsedStructureVersion(
	view: CollapsedSectionsView | null | undefined,
) {
	const state =
		view && !view.isDestroyed
			? collapsedHiddenBlocksState(view.state)
			: undefined;
	return state && hasFolds(state) ? state.structureVersion : undefined;
}

function sameBlockIds(left: ReadonlySet<string>, right: ReadonlySet<string>) {
	return (
		left.size === right.size && [...left].every((blockId) => right.has(blockId))
	);
}

function collapsedHiddenBlocksState(state: EditorState) {
	return collapsedSectionsPluginKey.getState(state);
}

/**
 * Hides the given blocks through decorations. Returns false when the editor has no
 * collapsed-sections plugin, so the caller hides them another way.
 */
export function syncCollapsedHiddenBlocks(
	view: CollapsedSectionsView | null | undefined,
	ids: FoldIds,
) {
	if (!view || view.isDestroyed) return false;

	const current = collapsedHiddenBlocksState(view.state);
	if (!current) return false;
	if (
		sameBlockIds(current.hiddenBlockIds, ids.hiddenBlockIds) &&
		sameBlockIds(current.collapsedHeadingIds, ids.collapsedHeadingIds)
	)
		return true;

	view.dispatch(
		view.state.tr
			.setMeta(collapsedSectionsPluginKey, ids)
			.setMeta("addToHistory", false),
	);
	return true;
}

export const createTolariaCollapsedSectionsExtension = createExtension(() => ({
	key: "tolariaCollapsedSections",
	prosemirrorPlugins: [
		new Plugin<CollapsedHiddenBlocksState>({
			key: collapsedSectionsPluginKey,
			props: {
				decorations: (state) =>
					collapsedHiddenBlocksState(state)?.decorations ?? DecorationSet.empty,
			},
			state: {
				init: () => EMPTY_STATE,
				apply: nextCollapsedHiddenBlocksState,
			},
		}),
	],
}));
