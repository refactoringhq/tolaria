import type { Node as ProsemirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const CODE_BLOCK_TYPE = "codeBlock";
const LINE_NUMBER_CLASS = "editor__code-line-numbers";
const lineNumberPluginKey = new PluginKey<DecorationSet>(
	"tolariaCodeBlockLineNumbers",
);

function lineNumberText(source: string): string {
	return source
		.split("\n")
		.map((_, index) => String(index + 1))
		.join("\n");
}

function lineNumberGutter(position: number, node: ProsemirrorNode): Decoration {
	const numbers = lineNumberText(node.textContent);
	return Decoration.widget(
		position + 1,
		(view) => {
			const gutter = view.dom.ownerDocument.createElement("span");
			gutter.className = LINE_NUMBER_CLASS;
			gutter.dataset.codeLineNumbers = numbers;
			gutter.setAttribute("aria-hidden", "true");
			gutter.setAttribute("contenteditable", "false");
			return gutter;
		},
		{
			ignoreSelection: true,
			key: `code-line-gutter-${position}-${numbers}`,
			side: -1,
		},
	);
}

function buildLineNumberDecorations(doc: ProsemirrorNode): DecorationSet {
	const decorations: Decoration[] = [];
	doc.descendants((node, position) => {
		if (node.type.name !== CODE_BLOCK_TYPE) return true;

		decorations.push(lineNumberGutter(position, node));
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
