import { BlockNoteEditor } from "@blocknote/core";
import { type EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { schema } from "./editorSchema";
import {
	createWikilinkEditSession,
	findWikilinkBeforeCursor,
	insertWikilinkEditQuery,
	removeWikilinkForEdit,
	settleWikilinkEdit,
} from "./wikilinkEditing";

type InlineContent = Array<
	string | { type: "wikilink"; props: { target: string } }
>;

function editorWith(content: InlineContent) {
	const editor = BlockNoteEditor.create({ schema });
	editor.replaceBlocks(editor.document, [
		{ type: "paragraph", content: content as never },
	]);
	return editor;
}

function paragraphStart(state: EditorState): number {
	let start = -1;
	state.doc.descendants((node, pos) => {
		if (start === -1 && node.type.name === "paragraph") start = pos + 1;
		return start === -1;
	});
	return start;
}

function withCursor(state: EditorState, offset: number): EditorState {
	const pos = paragraphStart(state) + offset;
	return state.apply(
		state.tr.setSelection(TextSelection.create(state.doc, pos)),
	);
}

function paragraphText(state: EditorState): string {
	const $start = state.doc.resolve(paragraphStart(state));
	return $start.parent.textBetween(
		0,
		$start.parent.content.size,
		"",
		(node) => `[[${node.attrs.target}]]`,
	);
}

function startEdit(state: EditorState) {
	const link = findWikilinkBeforeCursor(state);
	if (!link) throw new Error("expected a wikilink before the cursor");
	const session = createWikilinkEditSession(state, link);
	let next = state.apply(removeWikilinkForEdit(state, link));
	next = next.apply(next.tr.insertText("[["));
	next = next.apply(insertWikilinkEditQuery(next, link.target));
	return { session, state: next };
}

function pickNote(
	state: EditorState,
	from: number,
	target: string,
): EditorState {
	const query = state.selection.from - from;
	let next = state.apply(state.tr.delete(from, from + query));
	const node = next.schema.nodes.wikilink.create({ target });
	next = next.apply(next.tr.insert(from, node));
	return next.apply(next.tr.insertText(" ", from + 1));
}

describe("wikilink editing in the rich editor", () => {
	it("finds the wikilink only when the cursor sits right after it", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan" } },
			" today",
		]);
		const state = editor._tiptapEditor.state;

		expect(findWikilinkBeforeCursor(withCursor(state, 5))).toEqual({
			pos: paragraphStart(state) + 4,
			target: "Project Plan",
		});
		expect(findWikilinkBeforeCursor(withCursor(state, 4))).toBeNull();
		expect(findWikilinkBeforeCursor(withCursor(state, 6))).toBeNull();
	});

	it("turns the link into the [[ query text with the cursor at its end", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan" } },
			" today",
		]);
		const { state } = startEdit(withCursor(editor._tiptapEditor.state, 5));

		expect(paragraphText(state)).toBe("See [[Project Plan today");
		expect(state.selection.from).toBe(
			paragraphStart(state) + 4 + "[[Project Plan".length,
		);
	});

	it("replaces the target with the picked note and keeps a single space after it", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan" } },
			" today",
		]);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);
		const picked = pickNote(state, session.from, "Meeting Notes");

		const settle = settleWikilinkEdit(picked, session);
		const settled = settle ? picked.apply(settle) : picked;

		expect(paragraphText(settled)).toBe("See [[Meeting Notes]] today");
	});

	it("keeps heading links as they are picked", () => {
		const editor = editorWith([
			{ type: "wikilink", props: { target: "Project Plan" } },
		]);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 1),
		);
		const picked = pickNote(state, session.from, "Meeting Notes#Agenda");

		const settle = settleWikilinkEdit(picked, session);
		const settled = settle ? picked.apply(settle) : picked;

		expect(paragraphText(settled)).toBe("[[Meeting Notes#Agenda]] ");
	});

	it("puts the original link back when the picker closes without a change", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan#Goals" } },
			" today",
		]);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);

		const restore = settleWikilinkEdit(state, session);
		if (!restore) throw new Error("expected the original link to be restored");
		const restored = state.apply(restore);

		expect(paragraphText(restored)).toBe("See [[Project Plan#Goals]] today");
		expect(findWikilinkBeforeCursor(restored)).toEqual({
			pos: session.from,
			target: "Project Plan#Goals",
		});
	});

	it("leaves typed text alone when the user changed the query and closed the picker", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan" } },
			" today",
		]);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);
		const typed = state.apply(state.tr.insertText(" v2"));

		expect(settleWikilinkEdit(typed, session)).toBeNull();
		expect(paragraphText(typed)).toBe("See [[Project Plan v2 today");
	});
});
