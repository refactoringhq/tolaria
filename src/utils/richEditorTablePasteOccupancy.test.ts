import { BlockNoteEditor } from "@blocknote/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { schema } from "../components/editorSchema";
import { resolveBlocksForTarget } from "../hooks/editorBlockResolution";
import {
	installRichEditorMarkdownSerializer,
	serializeRichEditorDocumentToMarkdown,
} from "./richEditorMarkdown";
import { installRichEditorSafeTablePaste } from "./richEditorSafeTablePaste";

type CellSpec = { text: string; colspan?: number; rowspan?: number };

const NOTE_PATH = "/vault/table-paste.md";
const TWO_BY_TWO_NOTE = [
	"| Name | Status |",
	"| --- | --- |",
	"| Alpha | Done |",
	"",
	"Intro",
	"",
].join("\n");

const mountedEditors: BlockNoteEditor<
	typeof schema.blockSchema,
	typeof schema.inlineContentSchema,
	typeof schema.styleSchema
>[] = [];

// jsdom has no ClipboardEvent, which ProseMirror's view.pasteHTML creates.
class TestClipboardEvent extends Event {
	readonly clipboardData = null;
}

beforeEach(() => {
	vi.stubGlobal("ClipboardEvent", TestClipboardEvent);
});

afterEach(() => {
	vi.unstubAllGlobals();
	for (const editor of mountedEditors) editor.unmount();
	mountedEditors.length = 0;
	document.body.replaceChildren();
});

function tableMarkup(rows: CellSpec[][]): string {
	const table = document.createElement("table");
	const body = table.createTBody();
	for (const cells of rows) {
		const row = body.insertRow();
		for (const { text, colspan, rowspan } of cells) {
			const cell = row.insertCell();
			cell.textContent = text;
			if (colspan !== undefined) cell.colSpan = colspan;
			if (rowspan !== undefined) cell.rowSpan = rowspan;
		}
	}
	return String(Reflect.get(table, "outerHTML"));
}

function paragraphMarkup(text: string): string {
	const paragraph = document.createElement("p");
	paragraph.textContent = text;
	return String(Reflect.get(paragraph, "outerHTML"));
}

async function openNote(source: string) {
	const mount = document.createElement("div");
	document.body.append(mount);
	const editor = BlockNoteEditor.create({ schema });
	editor.mount(mount);
	mountedEditors.push(editor);
	installRichEditorMarkdownSerializer(editor);
	installRichEditorSafeTablePaste(editor);
	const { blocks } = await resolveBlocksForTarget({
		editor,
		cache: new Map(),
		content: source,
		targetPath: NOTE_PATH,
	});
	editor.replaceBlocks(editor.document, blocks);
	return editor;
}

async function pasteBelowTableAndReopen(markup: string): Promise<string> {
	const editor = await openNote(TWO_BY_TWO_NOTE);
	const lastBlock = editor.document[editor.document.length - 1];
	editor.setTextCursorPosition(lastBlock, "end");
	editor.pasteHTML(markup);
	const saved = serializeRichEditorDocumentToMarkdown({
		editor,
		tabContent: TWO_BY_TWO_NOTE,
		notePath: NOTE_PATH,
	});
	const reopened = await openNote(saved);
	return serializeRichEditorDocumentToMarkdown({
		editor: reopened,
		tabContent: saved,
		notePath: NOTE_PATH,
	});
}

function expectAllText(markdown: string, texts: string[]): void {
	for (const text of texts) expect(markdown).toContain(text);
}

describe("pasting into a note with a table (TOL-691)", () => {
	it("keeps the next cell in column three when a colspan crosses a rowspan (TOL-693)", async () => {
		const saved = await pasteBelowTableAndReopen(
			tableMarkup([
				[{ text: "A" }, { text: "Tall", rowspan: 2 }, { text: "C" }],
				[{ text: "Wide", colspan: 3 }, { text: "Next" }],
			]),
		);

		expect(saved).toContain(
			["| A | Tall | C |", "| --- | --- | --- |", "| Wide |  | Next |"].join(
				"\n",
			),
		);
	});

	it("keeps all four cells and the pasted paragraph", async () => {
		const reopened = await pasteBelowTableAndReopen(
			paragraphMarkup("Alpha paragraph"),
		);

		expectAllText(reopened, [
			"Name",
			"Status",
			"Alpha",
			"Done",
			"Alpha paragraph",
		]);
	});

	it("pastes a table whose rowspan pushes a row past the grid without an occupancy error", async () => {
		const markup = tableMarkup([
			[{ text: "Merged", rowspan: 2 }, { text: "Top" }],
			[{ text: "Left" }, { text: "Right" }],
		]);

		const reopened = await pasteBelowTableAndReopen(markup);

		expectAllText(reopened, ["Name", "Done", "Merged", "Top", "Left", "Right"]);
		expect(reopened).toContain("| Merged | Top |  |");
		expect(reopened).toContain("|  | Left | Right |");
	});

	it("pastes a table whose rowspan runs past the last row", async () => {
		const markup = tableMarkup([
			[{ text: "One" }, { text: "Tall", rowspan: 3 }],
			[{ text: "Two" }],
		]);

		const reopened = await pasteBelowTableAndReopen(markup);

		expectAllText(reopened, ["Name", "One", "Tall", "Two"]);
	});

	it("pastes a table whose colspan runs into a merged row", async () => {
		const markup = tableMarkup([
			[{ text: "A" }, { text: "B", rowspan: 2 }],
			[{ text: "Wide", colspan: 2 }],
		]);

		const reopened = await pasteBelowTableAndReopen(markup);

		expectAllText(reopened, ["Name", "A", "B", "Wide"]);
	});
});
