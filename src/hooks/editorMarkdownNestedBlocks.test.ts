import { BlockNoteEditor } from "@blocknote/core";
import type { useCreateBlockNote } from "@blocknote/react";
import type { Transaction } from "@tiptap/pm/state";
import { describe, expect, it } from "vitest";
import { schema } from "../components/editorSchema";
import {
	installRichEditorMarkdownSerializer,
	serializeRichEditorDocumentToMarkdown,
} from "../utils/richEditorMarkdown";
import { resolveBlocksForTarget } from "./editorBlockResolution";

type Editor = ReturnType<typeof useCreateBlockNote>;
type Block = Editor["document"][number];
type Edit = (editor: Editor) => void;
type MarkdownText = string;
/** Text as the editor shows it. */
type ShownText = string;

const notePath = "/vault/plan.md";

async function openNote(content: MarkdownText): Promise<Editor> {
	const editor = BlockNoteEditor.create({ schema }) as Editor;
	installRichEditorMarkdownSerializer(editor);
	const { blocks } = await resolveBlocksForTarget({
		editor,
		cache: new Map(),
		content,
		targetPath: notePath,
	});
	editor.replaceBlocks(editor.document, blocks as Block[]);
	return editor;
}

function save(editor: Editor, tabContent: MarkdownText): MarkdownText {
	return serializeRichEditorDocumentToMarkdown({
		editor,
		tabContent,
		notePath,
	});
}

/** What a note looks like. The empty paragraph that the editor adds at the end doesn't count. */
function look(editor: Editor): string {
	const blocks = JSON.stringify(editor.document, (key, value) =>
		key === "id" ? undefined : value,
	);
	return blocks.replace(
		/,\{"type":"paragraph"[^[\]]*"content":\[\],"children":\[\]\}\]$/,
		"]",
	);
}

function allBlocks(blocks: Block[]): Block[] {
	return blocks.flatMap((block) => [block, ...allBlocks(block.children)]);
}

function findBlock(editor: Editor, matches: (block: Block) => boolean): Block {
	const block = allBlocks(editor.document).find(matches);
	if (!block) throw new Error("The note has no such block");
	return block;
}

function hasText(text: ShownText): (block: Block) => boolean {
	return (block) => JSON.stringify(block.content ?? []).includes(text);
}

/** Types where a click at the end of the line puts the cursor. */
function typeAtEndOf(line: ShownText, typed: ShownText): Edit {
	return (editor) => {
		editor.setTextCursorPosition(findBlock(editor, hasText(line)), "end");
		editor.transact((tr: Transaction) => {
			tr.insertText(typed);
		});
	};
}

function typeAfter(text: ShownText, typed: ShownText): Edit {
	return (editor) => {
		editor.transact((tr: Transaction) => {
			let position = 0;
			tr.doc.descendants((node, start) => {
				const index = node.text?.indexOf(text) ?? -1;
				if (index >= 0) position = start + index + text.length;
			});
			tr.insertText(typed, position);
		});
	};
}

function addAtEnd(content: ShownText): Edit {
	return (editor) => {
		const [last] = editor.document.slice(-1);
		editor.insertBlocks([{ type: "paragraph", content }], last, "after");
	};
}

const PAGE = ["```html", `<p>Hello</p>`, "```"].join("\n");

type Sample = [name: string, type: string, markdown: MarkdownText];

const TEA = "```js\ntea()\n```";
const CODE: Sample = ["a code block", "codeBlock", TEA];

/** The blocks that BlockNote's own writer leaves out when they are in another block. */
const SPECIAL_BLOCKS: Sample[] = [
	["a diagram", "mermaidBlock", "```mermaid\ngraph TD\n  A --> B\n```"],
	["a page", "htmlBlock", PAGE],
	["a whiteboard", "tldrawBlock", '```tldraw\n{"store":{}}\n```'],
	["a callout", "calloutBlock", "> [!note] Tea\n> with milk"],
];

function indented(markdown: MarkdownText, indent: string): MarkdownText {
	return markdown.replace(/^/gm, indent);
}

/** Lists that have a block in one of their items. */
function listsWith(markdown: MarkdownText): MarkdownText[] {
	return [
		`Top\n\n- Plan:\n\n${indented(markdown, "    ")}\n\n- Milk\n\nEnd\n`,
		`Top\n\n1. Plan:\n\n${indented(markdown, "    ")}\n2. Milk\n\nEnd\n`,
		`Top\n\n* Tea\n    * Plan:\n\n${indented(markdown, "        ")}\n* Milk\n\nEnd\n`,
	];
}

/** Lists with "Plan" in the line right above the block. */
function tightListsWith(markdown: MarkdownText): MarkdownText[] {
	const below = indented(markdown, "    ");
	return [
		`Top\n\n- Plan\n${below}\n- Milk\n\nEnd\n`,
		`Top\n\n1. Plan\n${below}\n2. Milk\n\nEnd\n`,
		`Top\n\n- [ ] Plan\n${below}\n- [ ] Milk\n\nEnd\n`,
		`Top\n\n- The **Plan**\n${below}\n- Milk\n\nEnd\n`,
		`Top\n\n- Tea\n${indented(TEA, "    ")}\n    Plan\n${below}\n- Milk\n\nEnd\n`,
	];
}

const EDITS_ELSEWHERE: [edit: Edit, from: string, to: string][] = [
	[typeAfter("Top", "s"), "Top", "Tops"],
	[typeAfter("Milk", "s"), "Milk", "Milks"],
	[typeAfter("Plan", "s"), "Plan", "Plans"],
	[addAtEnd("New"), "End\n", "End\n\nNew\n"],
];

describe("editing a note with a list item that has another block in it", () => {
	it.each(SPECIAL_BLOCKS)("keeps %s", async (_name, type, markdown) => {
		for (const note of listsWith(markdown)) {
			for (const [edit, from, to] of EDITS_ELSEWHERE) {
				const editor = await openNote(note);
				findBlock(editor, (block) => block.type === type);
				expect(save(editor, note)).toBe(note);
				edit(editor);
				expect(save(editor, note)).toBe(note.replace(from, to));
			}
		}
	});

	it.each([...SPECIAL_BLOCKS, CODE])(
		"types at the end of the line right above %s",
		async (_name, type, markdown) => {
			for (const note of tightListsWith(markdown)) {
				const editor = await openNote(note);
				findBlock(editor, (block) => block.type === type);
				expect(save(editor, note)).toBe(note);
				typeAtEndOf("Plan", "s")(editor);
				expect(save(editor, note)).toBe(note.replace("Plan", "Plans"));
			}
		},
	);

	it.each([
		["code that ends in a space", "```js\nmilk() \n```", "milk() "],
		["a table", "| Tea |\n| --- |\n| Milk |", "Milk"],
	])("shows %s right above a block as it is", async (_name, above, text) => {
		const note = `- Plan\n\n${indented(above, "    ")}\n\n${indented(TEA, "    ")}\n`;
		const editor = await openNote(note);
		findBlock(editor, hasText(`"${text}"`));
		expect(save(editor, note)).toBe(note);
	});

	it.each(SPECIAL_BLOCKS)("removes %s", async (_name, type, markdown) => {
		const words = (text: MarkdownText) => text.split(/\s+/);
		for (const [index, note] of listsWith(markdown).entries()) {
			const editor = await openNote(note);
			editor.removeBlocks([findBlock(editor, (block) => block.type === type)]);
			const saved = save(editor, note);
			expect(words(saved)).toEqual(words(listsWith("").at(index) ?? ""));
			expect(look(await openNote(saved))).toBe(look(editor));
		}
	});
});

describe("moving a list item into the block above it", () => {
	it.each(SPECIAL_BLOCKS)(
		"keeps an item that is now in %s",
		async (_name, _type, markdown) => {
			const note = `Top\n\n${markdown}\n\n- Milk\n- Tea\n`;
			const editor = await openNote(note);
			editor.setTextCursorPosition(findBlock(editor, hasText("Milk")));
			editor.nestBlock();
			const saved = save(editor, note);
			expect(saved).toBe(note);
			expect(look(await openNote(saved))).toContain("Milk");
		},
	);
});
