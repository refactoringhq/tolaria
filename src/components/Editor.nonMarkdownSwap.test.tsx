import { fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { VaultEntry } from "../types";
import { resetVaultConfigStore } from "../utils/vaultConfigStore";
import {
	flushEditorSwapWork,
	mockEditor,
	mockEntry,
	renderEditor,
	resetEditorTestState,
} from "./Editor.helpers.test";

function textEntry(filename: string): VaultEntry {
	return {
		...mockEntry,
		path: `/vault/reports/${filename}`,
		filename,
		title: filename,
		fileKind: "text",
	};
}

async function openTextFile(filename: string, content: string) {
	const entry = textEntry(filename);
	renderEditor({
		tabs: [{ entry, content }],
		activeTabPath: entry.path,
		entries: [entry],
		vaultPath: "/vault",
	});
	await flushEditorSwapWork();
}

const fontFace = `@font-face { src: url("data:font/woff2;base64,${"A".repeat(64)}"); }`;
const lt = String.fromCharCode(60);
const fontHeavyPage = `${lt}!doctype html>\n${lt}html>${lt}head>${lt}style>\n${fontFace}\n${lt}/style>${lt}/head>\n${lt}body>${lt}h1>Report${lt}/h1>${lt}/body>${lt}/html>\n`;
const markdownNote = `# Plain note\n\n${lt}div>Body text${lt}/div>\n`;

describe("Editor with non-Markdown files", () => {
	beforeEach(() => {
		resetEditorTestState();
		mockEditor.tryParseMarkdownToBlocks.mockClear();
	});

	afterEach(() => {
		resetVaultConfigStore();
	});

	it("does not parse an HTML file through the hidden rich editor", async () => {
		await openTextFile("fonts.html", fontHeavyPage);

		expect(screen.getByTestId("html-file-preview")).toBeInTheDocument();
		expect(mockEditor.tryParseMarkdownToBlocks).not.toHaveBeenCalled();
	});

	it("opens the original HTML source in Raw mode without parsing it", async () => {
		await openTextFile("fonts.html", fontHeavyPage);
		fireEvent.click(
			screen.getByRole("button", { name: "Open the raw editor" }),
		);

		const rawEditor = await screen.findByTestId("raw-editor-codemirror");
		expect(rawEditor.textContent).toContain("@font-face");
		expect(mockEditor.tryParseMarkdownToBlocks).not.toHaveBeenCalled();
	});

	it("does not parse other text files through the hidden rich editor", async () => {
		await openTextFile("fonts.css", fontFace);

		expect(
			await screen.findByTestId("raw-editor-codemirror"),
		).toBeInTheDocument();
		expect(mockEditor.tryParseMarkdownToBlocks).not.toHaveBeenCalled();
	});

	it("still parses Markdown notes into the rich editor", async () => {
		renderEditor({
			tabs: [{ entry: mockEntry, content: markdownNote }],
			activeTabPath: mockEntry.path,
			entries: [mockEntry],
		});

		await vi.waitFor(() => {
			expect(mockEditor.tryParseMarkdownToBlocks).toHaveBeenCalledWith(
				expect.stringContaining("Body text"),
			);
		});
	});
});
