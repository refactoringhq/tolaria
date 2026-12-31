import { BlockNoteEditor } from "@blocknote/core";
import { describe, expect, it, vi } from "vitest";
import { schema } from "../components/editorSchema";
import { imitateAppleSiliconWebKit } from "../test-utils/appleSiliconWebKit";
import { normalizeUnsafeTableCardinalities } from "./blockNoteTableCardinality";
import {
	installRichEditorSafeTablePaste,
	sanitizePastedTableSpans,
} from "./richEditorSafeTablePaste";

type CellSpec = { text: string; span?: string };

function tableMarkup(rows: CellSpec[][]): string {
	const table = document.createElement("table");
	const body = table.createTBody();
	for (const cells of rows) {
		const row = body.insertRow();
		for (const { text, span } of cells) {
			const cell = row.insertCell();
			cell.textContent = text;
			if (span !== undefined) cell.setAttribute("colspan", span);
		}
	}
	return String(Reflect.get(table, "outerHTML"));
}

function unsafeSpanTable(span: string): string {
	return tableMarkup([
		[{ text: "Name" }, { text: "Status" }],
		[{ text: "Alpha", span }],
	]);
}

function guardedEditor() {
	const editor = BlockNoteEditor.create({ schema });
	const viewPaste = vi.fn();
	Object.defineProperty(editor, "prosemirrorView", {
		configurable: true,
		value: Object.fromEntries([["pasteHTML", viewPaste]]),
	});
	installRichEditorSafeTablePaste(editor);
	return { editor, viewPaste };
}

describe("rich editor safe table paste", () => {
	it.each([
		[0, false],
		[1, true],
		[1000, true],
		[1001, false],
		[10000, false],
		[1.5, false],
		[-1, false],
	] as const)(
		"uses the same span rule for paste and serialization: %s",
		(span, safe) => {
			const pasted = sanitizePastedTableSpans(
				tableMarkup([[{ text: "A", span: String(span) }]]),
			);
			const serialized = normalizeUnsafeTableCardinalities([
				{
					type: "table",
					content: {
						type: "tableContent",
						rows: [
							{ cells: [{ type: "tableCell", props: { colspan: span } }] },
						],
					},
				},
			]) as {
				content: { rows: { cells: { props: { colspan: number }[] }[] } }[];
			}[];

			expect(pasted.includes(`colspan="${span}"`)).toBe(safe);
			expect(serialized[0]?.content.rows[0]?.cells[0]?.props.colspan).toBe(
				safe ? span : 1,
			);
		},
	);

	it("pastes Markdown with an unsafe table span without a RangeError", () => {
		const { editor, viewPaste } = guardedEditor();
		const markdown = ["Intro", "", unsafeSpanTable("1.5")].join("\n");

		expect(() => editor.pasteMarkdown(markdown)).not.toThrow();
		expect(viewPaste).toHaveBeenCalledTimes(1);
	});

	it("removes an unsafe span where WebKit misses what follows an emoji", () => {
		const markup = tableMarkup([[{ text: "🔨" }, { text: "A", span: "1.5" }]]);
		imitateAppleSiliconWebKit();

		expect(sanitizePastedTableSpans(markup)).not.toContain("1.5");
	});

	it("leaves markup without unsafe spans untouched", () => {
		const markup = tableMarkup([[{ text: "A", span: "2" }], [{ text: "B" }]]);

		expect(sanitizePastedTableSpans(markup)).toBe(markup);
		expect(sanitizePastedTableSpans("plain text")).toBe("plain text");
	});

	it("installs the guard once even when the editor hook re-renders", () => {
		const { editor, viewPaste } = guardedEditor();
		const guardedPaste = Reflect.get(editor, "pasteHTML");

		installRichEditorSafeTablePaste(editor);
		editor.pasteHTML(unsafeSpanTable("2"));

		expect(Reflect.get(editor, "pasteHTML")).toBe(guardedPaste);
		expect(viewPaste).toHaveBeenCalledTimes(1);
	});

	it("ignores values that are not BlockNote editors", () => {
		expect(() => installRichEditorSafeTablePaste(null)).not.toThrow();
		expect(() => installRichEditorSafeTablePaste({})).not.toThrow();
	});

	it("strips script handlers from pasted markup before BlockNote parses it", () => {
		const { editor, viewPaste } = guardedEditor();
		const image = document.createElement("img");
		image.setAttribute("src", "https://example.com/a.png");
		image.setAttribute("onerror", "window.pasted = true");

		editor.pasteHTML(String(Reflect.get(image, "outerHTML")), true);

		const pasted = String(viewPaste.mock.calls[0]?.[0]);
		expect(pasted).toContain("https://example.com/a.png");
		expect(pasted).not.toContain("onerror");
	});

	it("sanitizes raw BlockNote clipboard markup before ProseMirror parses it", () => {
		const { editor, viewPaste } = guardedEditor();

		editor.pasteHTML(unsafeSpanTable("-2"), true);

		expect(viewPaste).toHaveBeenCalledTimes(1);
		expect(String(viewPaste.mock.calls[0]?.[0])).not.toContain("-2");
	});
});
