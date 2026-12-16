import { BlockNoteEditor } from "@blocknote/core";
import { type EditorState, TextSelection } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { schema } from "./editorSchema";
import {
	abandonWikilinkEdit,
	createWikilinkEditSession,
	findWikilinkAtCursor,
	findWikilinkBeforeCursor,
	insertWikilinkEditQuery,
	removeWikilinkForEdit,
	settleWikilinkEdit,
	type WikilinkTargetFormatter,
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

const SEE_PROJECT_PLAN: InlineContent = [
	"See ",
	{ type: "wikilink", props: { target: "Project Plan" } },
	" today",
];

interface EditAndPickRequest {
	content: InlineContent;
	formatTarget?: WikilinkTargetFormatter;
	picked: string;
}

/** Edits the link that ends the content's first inline items, picks a note, and settles. */
function editAndPick({
	content,
	formatTarget,
	picked,
}: EditAndPickRequest): string {
	const linkEnd = content[0] === "See " ? 5 : 1;
	const editor = editorWith(content);
	const { session, state } = startEdit(
		withCursor(editor._tiptapEditor.state, linkEnd),
	);
	const pickedState = pickNote(state, session.from, picked);
	const settle = settleWikilinkEdit(pickedState, session, formatTarget);
	return paragraphText(settle ? pickedState.apply(settle) : pickedState);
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

	it("finds a wikilink on either side of the cursor for keyboard editing", () => {
		const editor = editorWith([
			"See ",
			{ type: "wikilink", props: { target: "Project Plan|Plan" } },
			" today",
		]);
		const state = editor._tiptapEditor.state;
		expect(findWikilinkAtCursor(withCursor(state, 5))).toEqual({
			pos: paragraphStart(state) + 4,
			target: "Project Plan|Plan",
		});
		expect(findWikilinkAtCursor(withCursor(state, 4))).toEqual({
			pos: paragraphStart(state) + 4,
			target: "Project Plan|Plan",
		});
		expect(findWikilinkAtCursor(withCursor(state, 6))).toBeNull();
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
		expect(
			editAndPick({ content: SEE_PROJECT_PLAN, picked: "Meeting Notes" }),
		).toBe("See [[Meeting Notes]] today");
	});

	it("rewrites the picked target with the formatter", () => {
		expect(
			editAndPick({
				content: SEE_PROJECT_PLAN,
				formatTarget: (target) =>
					target === "meeting-notes" ? "Meeting Notes" : target,
				picked: "meeting-notes",
			}),
		).toBe("See [[Meeting Notes]] today");
	});

	it("keeps heading links as they are picked", () => {
		expect(
			editAndPick({
				content: [{ type: "wikilink", props: { target: "Project Plan" } }],
				picked: "Meeting Notes#Agenda",
			}),
		).toBe("[[Meeting Notes#Agenda]] ");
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

	it("puts the original link back when the user changed the query and cancelled", () => {
		const editor = editorWith(SEE_PROJECT_PLAN);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);
		let typed = state.apply(
			state.tr.delete(state.selection.from - 4, state.selection.from),
		);
		typed = typed.apply(typed.tr.insertText("Meet"));

		const restore = settleWikilinkEdit(typed, session);
		if (!restore) throw new Error("expected the original link to be restored");

		expect(paragraphText(typed.apply(restore))).toBe(
			"See [[Project Plan]] today",
		);
	});

	it("keeps the cursor where the user clicked when the cancelled link comes back", () => {
		const editor = editorWith(SEE_PROJECT_PLAN);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);
		const clickedAway = withCursor(state, "See [[Project Plan to".length);

		const restore = settleWikilinkEdit(clickedAway, session);
		if (!restore) throw new Error("expected the original link to be restored");
		const restored = clickedAway.apply(restore);

		expect(paragraphText(restored)).toBe("See [[Project Plan]] today");
		expect(restored.selection.from).toBe(paragraphStart(restored) + 8);
	});

	it("leaves the text alone when the user deleted the [[ trigger", () => {
		const editor = editorWith(SEE_PROJECT_PLAN);
		const { session, state } = startEdit(
			withCursor(editor._tiptapEditor.state, 5),
		);
		const removed = state.apply(
			state.tr.delete(session.from, state.selection.from),
		);

		expect(settleWikilinkEdit(removed, session)).toBeNull();
		expect(paragraphText(removed)).toBe("See  today");
	});

	it("starts the query on the note of a labelled link and keeps the label for the picked note", () => {
		const content: InlineContent = [
			"See ",
			{ type: "wikilink", props: { target: "Project Plan|the plan" } },
			" today",
		];
		const editor = editorWith(content);
		const { state } = startEdit(withCursor(editor._tiptapEditor.state, 5));

		expect(paragraphText(state)).toBe("See [[Project Plan today");
		expect(
			editAndPick({
				content,
				formatTarget: (target) => `${target}|the plan`,
				picked: "Meeting Notes",
			}),
		).toBe("See [[Meeting Notes|the plan]] today");
	});

	it("restores the link right away when the note picker could not open", () => {
		const editor = editorWith(SEE_PROJECT_PLAN);
		const start = withCursor(editor._tiptapEditor.state, 5);
		const link = findWikilinkBeforeCursor(start);
		if (!link) throw new Error("expected a wikilink before the cursor");
		const session = createWikilinkEditSession(start, link);
		let state = start.apply(removeWikilinkForEdit(start, link));
		state = state.apply(insertWikilinkEditQuery(state, link.target));

		const restore = abandonWikilinkEdit(state, session);
		if (!restore) throw new Error("expected the original link to be restored");

		expect(paragraphText(state.apply(restore))).toBe(
			"See [[Project Plan]] today",
		);
	});

	it("leaves another note's wikilink alone when the picker closes after a note switch", () => {
		const editor = editorWith(SEE_PROJECT_PLAN);
		const { session } = startEdit(withCursor(editor._tiptapEditor.state, 5));
		const otherNote = editorWith([
			"Saw ",
			{ type: "wikilink", props: { target: "other-note" } },
			"  later",
		])._tiptapEditor.state;

		expect(
			settleWikilinkEdit(otherNote, session, () => "Rewritten"),
		).toBeNull();
	});
});
