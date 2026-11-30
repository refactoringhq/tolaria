import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const editorThemeCss = readFileSync("src/components/EditorTheme.css", "utf8");
const editorCss = readFileSync("src/components/Editor.css", "utf8");

describe("rich editor scroll-beyond-last-line space", () => {
	it("restores visible scrollbars only for regular note editors", () => {
		expect(editorCss).toMatch(
			/\.editor-scroll-area:not\(\.editor-scroll-area--sheet\)\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*var\(--scrollbar-thumb\) var\(--scrollbar-track\);/s,
		);
		expect(editorCss).toMatch(
			/\.editor-scroll-area:not\(\.editor-scroll-area--sheet\)::-webkit-scrollbar\s*\{[^}]*display:\s*block;[^}]*width:\s*var\(--scrollbar-size\);/s,
		);
		expect(editorCss).toMatch(
			/\.editor-scroll-area--sheet\s*\{[^}]*overflow:\s*hidden;/s,
		);
	});

	it("reserves half of the viewport after the BlockNote document", () => {
		expect(editorThemeCss).toMatch(
			/\.editor__blocknote-container \.bn-editor\s*\{[^}]*padding-bottom:\s*max\(var\(--editor-padding-vertical\),\s*50vh\)/s,
		);
	});

	it("removes print spacing even after the export-mode timer expires", () => {
		expect(editorCss).toMatch(
			/body:has\(\[data-note-pdf-export-root="true"\]\) \.bn-editor\s*\{[^}]*padding:\s*0;/s,
		);
	});
});
