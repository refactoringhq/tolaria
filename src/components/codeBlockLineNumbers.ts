import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

const CODE_BLOCK_TYPE = "codeBlock";
const LINE_NUMBER_CLASS = "editor__code-line-number";
const lineNumberPluginKey = new PluginKey<DecorationSet>(
	"tolariaCodeBlockLineNumbers",
);

function lineStartOffsets(source: string): number[] {
	const offsets = [0];
	for (let offset = 0; offset < source.length; offset += 1) {
		if (source.charCodeAt(offset) === 10) offsets.push(offset + 1);
	}
	return offsets;
}

function createLineNumberMarker(
	view: EditorView,
	lineNumber: number,
): HTMLElement {
	const marker = view.dom.ownerDocument.createElement("span");
	marker.className = LINE_NUMBER_CLASS;
	marker.dataset.codeLineNumber = String(lineNumber);
	marker.setAttribute("aria-hidden", "true");
	marker.setAttribute("contenteditable", "false");
	return marker;
}

function lineNumberWidget(position: number, lineNumber: number): Decoration {
	return Decoration.widget(
		position,
		(view) => createLineNumberMarker(view, lineNumber),
		{
			ignoreSelection: true,
			key: `code-line-${position}-${lineNumber}`,
			side: -1,
		},
	);
}

function buildLineNumberDecorations(doc: ProsemirrorNode): DecorationSet {
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name !== CODE_BLOCK_TYPE) return true;

		lineStartOffsets(node.textContent).forEach((offset, index) => {
			decorations.push(lineNumberWidget(position + 1 + offset, index + 1));
		});
		return false;
	});
	return DecorationSet.create(doc, decorations);
}

function positionTouchesCodeBlock(
	doc: ProsemirrorNode,
	position: number,
): boolean {
	const resolved = doc.resolve(
		Math.max(0, Math.min(position, doc.content.size)),
	);
	for (let depth = resolved.depth; depth > 0; depth -= 1) {
		if (resolved.node(depth).type.name === CODE_BLOCK_TYPE) return true;
	}
	return doc.nodeAt(position)?.type.name === CODE_BLOCK_TYPE;
}

function rangeTouchesCodeBlock(
	doc: ProsemirrorNode,
	from: number,
	to: number,
): boolean {
	return (
		positionTouchesCodeBlock(doc, from - 1) ||
		positionTouchesCodeBlock(doc, from) ||
		positionTouchesCodeBlock(doc, to - 1) ||
		positionTouchesCodeBlock(doc, to)
	);
}

function transactionTouchesCodeBlock(transaction: Transaction): boolean {
	return transaction.mapping.maps.some((stepMap, index) => {
		const oldDoc = transaction.docs.at(index) ?? transaction.doc;
		const newDoc = transaction.docs.at(index + 1) ?? transaction.doc;
		let touchesCodeBlock = false;

		stepMap.forEach((oldFrom, oldTo, newFrom, newTo) => {
			touchesCodeBlock ||=
				rangeTouchesCodeBlock(oldDoc, oldFrom, oldTo) ||
				rangeTouchesCodeBlock(newDoc, newFrom, newTo);
		});
		return touchesCodeBlock;
	});
}

export function createCodeBlockLineNumberPlugin(): Plugin<DecorationSet> {
	return new Plugin<DecorationSet>({
		key: lineNumberPluginKey,
		props: {
			decorations: (state) =>
				lineNumberPluginKey.getState(state) ?? DecorationSet.empty,
		},
		state: {
			init: (_, state) => buildLineNumberDecorations(state.doc),
			apply: (transaction, decorations) => {
				if (!transaction.docChanged)
					return decorations.map(transaction.mapping, transaction.doc);
				return transactionTouchesCodeBlock(transaction)
					? buildLineNumberDecorations(transaction.doc)
					: decorations.map(transaction.mapping, transaction.doc);
			},
		},
	});
}
