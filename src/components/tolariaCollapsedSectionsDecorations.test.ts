import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { schema } from "./editorSchema";
import { BLOCK_OUTER_SELECTOR } from "./tolariaBlockNoteDom";
import { toggleCollapsedHeading } from "./tolariaCollapsedSections";
import {
	COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE,
	createTolariaCollapsedSectionsExtension,
	syncCollapsedHiddenBlocks,
} from "./tolariaCollapsedSectionsDecorations";

type FixtureBlock = PartialBlock<
	typeof schema.blockSchema,
	typeof schema.inlineContentSchema,
	typeof schema.styleSchema
>;
type TestEditor = ReturnType<typeof BlockNoteEditor.create>;

const cleanups: Array<() => void> = [];

function sectionBlocks(): FixtureBlock[] {
	return [
		{ id: "heading", type: "heading", content: "Heading", props: { level: 2 } },
		{ id: "hidden-a", type: "paragraph", content: "Hidden paragraph" },
		{ id: "hidden-b", type: "bulletListItem", content: "Hidden point" },
		{
			id: "next",
			type: "heading",
			content: "Next heading",
			props: { level: 2 },
		},
		{ id: "after", type: "paragraph", content: "After" },
	];
}

const mountedEditorRoots = new WeakMap<TestEditor, Element>();

function nestedSectionBlocks(): FixtureBlock[] {
	return [
		{ id: "outer", type: "heading", content: "Outer", props: { level: 2 } },
		{ id: "outer-text", type: "paragraph", content: "Outer text" },
		{ id: "inner", type: "heading", content: "Inner", props: { level: 3 } },
		{ id: "inner-text", type: "paragraph", content: "Inner text" },
		{
			id: "parent",
			type: "bulletListItem",
			content: "Parent",
			children: [{ id: "child", type: "bulletListItem", content: "Child" }],
		},
		{ id: "sibling", type: "heading", content: "Sibling", props: { level: 2 } },
	];
}

// The app's BlockNoteView renders the editor in .bn-editor inside this container.
function mountEditor({
	withPlugin = true,
	initialContent = sectionBlocks(),
} = {}) {
	const container = document.createElement("div");
	container.className = "editor__blocknote-container";
	const editorElement = document.createElement("div");
	editorElement.className = "bn-editor";
	container.appendChild(editorElement);
	document.body.appendChild(container);
	const editor = BlockNoteEditor.create({
		extensions: withPlugin ? [createTolariaCollapsedSectionsExtension()] : [],
		initialContent,
		schema,
	});
	editor.mount(editorElement);
	mountedEditorRoots.set(editor, editorElement);
	cleanups.push(() => {
		editor.unmount();
		container.remove();
	});
	return editor;
}

function requiredEditorElement(editor: TestEditor) {
	const editorElement = mountedEditorRoots.get(editor);
	if (!(editorElement instanceof HTMLElement))
		throw new Error("editor is not mounted");
	return editorElement;
}

function hiddenBlockIds(editor: TestEditor) {
	return Array.from(
		requiredEditorElement(editor).querySelectorAll(
			`[${COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE}]`,
		),
	).map((element) => element.getAttribute("data-id"));
}

function foldHeading(editor: TestEditor, headingId: string) {
	toggleCollapsedHeading(
		editor as never,
		headingId,
		requiredEditorElement(editor),
	);
}

function collapsedSectionStyleText() {
	return (
		document.head.querySelector("style[data-tolaria-collapsed-sections]")
			?.textContent ?? ""
	);
}

function nextFrame() {
	return new Promise((resolve) => {
		requestAnimationFrame(resolve);
	});
}

afterEach(() => {
	cleanups.splice(0).forEach((cleanup) => {
		cleanup();
	});
	document.head
		.querySelectorAll("style[data-tolaria-collapsed-sections]")
		.forEach((style) => {
			style.remove();
		});
});

describe("collapsed section decorations", () => {
	it("marks the blocks of a folded section instead of writing one selector per block", () => {
		const editor = mountEditor();

		foldHeading(editor, "heading");

		expect(hiddenBlockIds(editor)).toEqual(["hidden-a", "hidden-b"]);
		expect(collapsedSectionStyleText()).not.toContain('data-id="hidden-a"');
		expect(collapsedSectionStyleText()).toContain(
			`.bn-block-outer[${COLLAPSED_HIDDEN_BLOCK_ATTRIBUTE}] {\ndisplay: none !important;\n}`,
		);
		expect(collapsedSectionStyleText()).toContain('content: "...";');
	});

	it("uses the same rules for one fold or many and marks only the folded headings", () => {
		const editor = mountEditor();
		foldHeading(editor, "heading");
		const css = collapsedSectionStyleText();
		foldHeading(editor, "next");
		expect(collapsedSectionStyleText()).toBe(css);
		const marked = () =>
			Array.from(
				requiredEditorElement(editor).querySelectorAll(
					"[data-tolaria-collapsed-heading]",
				),
			).map((element) => element.getAttribute("data-id"));
		expect(marked()).toEqual(["heading", "next"]);
		foldHeading(editor, "heading");
		expect(marked()).toEqual(["next"]);
	});

	it("keeps a replaced block hidden when its id survives a structural edit", async () => {
		const editor = mountEditor();
		foldHeading(editor, "heading");
		editor.replaceBlocks(
			["hidden-a"],
			[{ id: "hidden-a", type: "paragraph", content: "Updated" }],
		);
		await nextFrame();
		await nextFrame();
		expect(hiddenBlockIds(editor)).toEqual(["hidden-a", "hidden-b"]);
	});

	it("shows the blocks again when the section is unfolded", () => {
		const editor = mountEditor();
		foldHeading(editor, "heading");

		foldHeading(editor, "heading");

		expect(hiddenBlockIds(editor)).toEqual([]);
	});

	it("keeps the section folded while typing next to it, without a new fold transaction", async () => {
		const editor = mountEditor();
		foldHeading(editor, "heading");
		const dispatch = vi.spyOn(editor._tiptapEditor.view, "dispatch");

		editor.setTextCursorPosition("after", "end");
		editor.insertInlineContent(" typed");
		editor.setTextCursorPosition("heading", "end");
		editor.insertInlineContent(" edited");
		await nextFrame();
		await nextFrame();

		expect(hiddenBlockIds(editor)).toEqual(["hidden-a", "hidden-b"]);
		const foldTransactions = dispatch.mock.calls.filter(
			([transaction]) => transaction.getMeta("addToHistory") === false,
		);
		expect(foldTransactions).toHaveLength(0);
	});

	it("does not rescan all rendered blocks on each keystroke with a fold", async () => {
		// BlockNote appends a trailing paragraph on the first edit to the last block.
		const editor = mountEditor({
			initialContent: [...sectionBlocks(), { id: "tail", type: "paragraph" }],
		});
		foldHeading(editor, "heading");
		editor.setTextCursorPosition("after", "end");
		await nextFrame();
		await nextFrame();
		const queries = vi.spyOn(requiredEditorElement(editor), "querySelectorAll");

		editor.insertInlineContent("a");
		await nextFrame();
		editor.insertInlineContent("b");
		await nextFrame();

		expect(queries).not.toHaveBeenCalledWith(BLOCK_OUTER_SELECTOR);
		expect(hiddenBlockIds(editor)).toEqual(["hidden-a", "hidden-b"]);
	});

	it("updates fold boundaries when a heading changes level just before typing", async () => {
		const editor = mountEditor({
			initialContent: [...sectionBlocks(), { id: "tail", type: "paragraph" }],
		});
		foldHeading(editor, "heading");
		await nextFrame();
		editor.updateBlock("next", { type: "heading", props: { level: 3 } });
		editor.setTextCursorPosition("heading", "end");
		editor.insertInlineContent("!");

		await nextFrame();

		expect(hiddenBlockIds(editor)).toEqual([
			"hidden-a",
			"hidden-b",
			"next",
			"after",
			"tail",
		]);
	});

	it("hides a block added at the end of a folded section on the next frame", async () => {
		const editor = mountEditor();
		foldHeading(editor, "heading");

		editor.insertBlocks(
			[{ id: "added", type: "paragraph", content: "Added" }],
			"hidden-b",
			"after",
		);
		await nextFrame();
		await nextFrame();

		expect(hiddenBlockIds(editor)).toEqual(["hidden-a", "hidden-b", "added"]);
	});

	it("keeps nested folds when the outer section is folded and unfolded", () => {
		const editor = mountEditor({ initialContent: nestedSectionBlocks() });
		foldHeading(editor, "inner");
		expect(hiddenBlockIds(editor)).toEqual(["inner-text", "parent", "child"]);

		foldHeading(editor, "outer");
		expect(hiddenBlockIds(editor)).toEqual([
			"outer-text",
			"inner",
			"inner-text",
			"parent",
			"child",
		]);

		foldHeading(editor, "outer");
		expect(hiddenBlockIds(editor)).toEqual(["inner-text", "parent", "child"]);
	});

	it("folds the children of a list item", () => {
		const editor = mountEditor({ initialContent: nestedSectionBlocks() });

		foldHeading(editor, "parent");

		expect(hiddenBlockIds(editor)).toEqual(["child"]);
	});

	it("falls back to the stylesheet for an editor without the plugin", () => {
		const editor = mountEditor({ withPlugin: false });

		foldHeading(editor, "heading");

		expect(hiddenBlockIds(editor)).toEqual([]);
		expect(collapsedSectionStyleText()).toContain(
			'.bn-block-outer[data-id="hidden-a"]',
		);
		expect(collapsedSectionStyleText()).toContain("display: none !important;");
	});
});

describe("syncCollapsedHiddenBlocks", () => {
	const ids = {
		hiddenBlockIds: new Set(["hidden-a"]),
		collapsedHeadingIds: new Set<string>(),
	};
	it("reports that it cannot hide blocks without a live editor view", () => {
		expect(syncCollapsedHiddenBlocks(null, ids)).toBe(false);
		expect(
			syncCollapsedHiddenBlocks(
				{ dispatch: vi.fn(), isDestroyed: true, state: {} as never },
				ids,
			),
		).toBe(false);
	});

	it("dispatches only when the hidden blocks change", () => {
		const editor = mountEditor();
		const view = editor._tiptapEditor.view;
		const dispatch = vi.spyOn(view, "dispatch");

		expect(syncCollapsedHiddenBlocks(view, ids)).toBe(true);
		expect(syncCollapsedHiddenBlocks(view, ids)).toBe(true);

		expect(dispatch).toHaveBeenCalledTimes(1);
		expect(hiddenBlockIds(editor)).toEqual(["hidden-a"]);
	});
});
