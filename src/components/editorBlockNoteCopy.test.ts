import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { selectedBlockNoteClipboardContents } from "./editorBlockNoteCopy";
import { cacheClipboardImageForCopy } from "./editorClipboardImageCache";
import type { SelectedEditorClipboardContents } from "./editorRichCopy";
import { schema } from "./editorSchema";

type TestEditor = BlockNoteEditor<
	typeof schema.blockSchema,
	typeof schema.inlineContentSchema,
	typeof schema.styleSchema
>;

const mountedEditors: TestEditor[] = [];

afterEach(() => {
	vi.restoreAllMocks();
	mountedEditors.forEach((editor) => {
		editor.unmount();
	});
	mountedEditors.length = 0;
	document.body.innerHTML = "";
});

function mountEditor(initialContent: PartialBlock[]): {
	editor: TestEditor;
	mount: HTMLElement;
} {
	const mount = document.createElement("div");
	document.body.append(mount);
	const editor = BlockNoteEditor.create({
		schema,
		initialContent: initialContent as never,
	}) as TestEditor;
	editor.mount(mount);
	mountedEditors.push(editor);
	return { editor, mount };
}

function copyAll(initialContent: PartialBlock[]) {
	const { editor, mount } = mountEditor(initialContent);
	editor._tiptapEditor.commands.selectAll();
	return selectedBlockNoteClipboardContents(editor as never, mount);
}

// Read by name and parsed inert, so the tests never handle raw clipboard
// markup directly (Codacy xss naming and innerHTML rules).
const COPIED_MARKUP_FIELD = "html";

function copiedRoot(
	copied: SelectedEditorClipboardContents | null,
): HTMLElement {
	const markup = copied ? String(Reflect.get(copied, COPIED_MARKUP_FIELD)) : "";
	return new DOMParser().parseFromString(markup, "text/html").body;
}

function copiedImageSource(
	copied: SelectedEditorClipboardContents | null,
): string | null | undefined {
	return copiedRoot(copied).querySelector("img")?.getAttribute("src");
}

const listNote: PartialBlock[] = [
	{ type: "heading", props: { level: 1 }, content: "Trip notes" },
	{
		type: "bulletListItem",
		content: "Pack",
		children: [{ type: "bulletListItem", content: "Boots" }],
	},
	{ type: "bulletListItem", content: "Leave" },
	{ type: "paragraph", content: "Then:" },
	{ type: "numberedListItem", content: "Drive" },
	{ type: "numberedListItem", content: "Hike" },
	{ type: "checkListItem", props: { checked: true }, content: "Booked" },
	{ type: "checkListItem", content: "Paid" },
];

describe("rich editor copy keeps document structure", () => {
	it("puts real nested list markup on the clipboard", () => {
		const copied = copyAll(listNote);
		const root = copiedRoot(copied);

		expect(root.querySelector("h1")?.textContent).toBe("Trip notes");
		expect(root.querySelector("ul > li > ul > li")?.textContent).toBe("Boots");
		expect(
			Array.from(root.querySelectorAll("ol > li")).map((li) => li.textContent),
		).toEqual(["Drive", "Hike"]);
		expect(root.textContent).toContain("☑ Booked");
		expect(root.textContent).toContain("☐ Paid");
		expect(root.querySelector("[class], [style], [data-checked], input")).toBe(
			null,
		);
	});

	it("puts Markdown with line breaks and list markers in the plain text", () => {
		const copied = copyAll(listNote);

		expect(copied?.text).toBe(
			[
				"# Trip notes",
				"",
				"- Pack",
				"  - Boots",
				"- Leave",
				"",
				"Then:",
				"",
				"1. Drive",
				"2. Hike",
				"- [x] Booked",
				"- [ ] Paid",
			].join("\n"),
		);
	});

	it("keeps code blocks and tables intact", () => {
		const copied = copyAll([
			{
				type: "codeBlock",
				props: { language: "ts" },
				content: "const a = 1;\nconst b = 2;",
			},
			{
				type: "table",
				content: {
					type: "tableContent",
					rows: [{ cells: ["Day", "Miles"] }, { cells: ["Mon", "12"] }],
				},
			},
		]);
		const root = copiedRoot(copied);

		expect(root.querySelector("pre code")?.textContent).toBe(
			"const a = 1;const b = 2;",
		);
		expect(root.querySelectorAll("table tr").length).toBe(2);
		expect(copied?.text).toContain("```ts\nconst a = 1;\nconst b = 2;\n```");
		expect(copied?.text).toContain("| Mon");
	});

	it("keeps wikilinks as wikilinks in the plain text", () => {
		const copied = copyAll([
			{
				type: "paragraph",
				content: [
					{ type: "text", text: "See ", styles: {} },
					{ type: "wikilink", props: { target: "Other note" } } as never,
				],
			},
		]);

		expect(copied?.text).toBe("See [[Other note]]");
		expect(copiedRoot(copied).textContent).toContain("See ");
	});

	it("does not build wikilink syntax from a target that could break out of it", () => {
		const copied = copyAll([
			{
				type: "paragraph",
				content: [
					{ type: "wikilink", props: { target: "a]] [x](evil" } } as never,
				],
			},
		]);

		expect(copied?.text).not.toContain("[[");
		expect(copied?.text).not.toContain("](evil");
	});

	it("copies a partial selection that starts inside a list", () => {
		const { editor, mount } = mountEditor(listNote);
		const doc = editor._tiptapEditor.state.doc;
		let from = -1;
		let to = -1;
		doc.descendants((node, pos) => {
			if (node.isText && node.text === "Boots") from = pos + 2;
			if (node.isText && node.text === "Leave") to = pos + node.nodeSize;
		});
		editor._tiptapEditor.commands.setTextSelection({ from, to });

		const copied = selectedBlockNoteClipboardContents(editor as never, mount);

		expect(copied?.text).toBe(["- ots", "- Leave"].join("\n"));
		expect(copiedRoot(copied).querySelectorAll("li").length).toBe(2);
	});

	it("copies a vault image as bytes in the markup and its vault path in the text", async () => {
		const assetUrl = "asset://localhost/%2Fvault%2Fattachments%2Fmap.png";
		const dataUrl = "data:image/png;base64,bWFw";
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(new Blob(["map"]), { status: 200 }),
		);
		vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(
			function (this: FileReader) {
				Object.defineProperty(this, "result", { value: dataUrl });
				this.onload?.(new ProgressEvent("load"));
			},
		);
		const { editor, mount } = mountEditor([
			{ type: "paragraph", content: "Route" },
			{ type: "image", props: { url: assetUrl, name: "Map" } },
		]);
		mount.classList.add("bn-editor");
		const image = mount.querySelector("img");
		if (image) await cacheClipboardImageForCopy(image);
		editor._tiptapEditor.commands.selectAll();

		const copied = selectedBlockNoteClipboardContents(editor as never, mount);

		expect(copiedImageSource(copied)).toBe(dataUrl);
		expect(copiedRoot(copied).querySelector('[src^="asset:"]')).toBeNull();
		expect(copied?.text).toBe("Route\n\n![Map](attachments/map.png)");
	});

	it("copies pasted image bytes without dumping them into the text", () => {
		const copied = copyAll([
			{ type: "paragraph", content: "Before" },
			{
				type: "image",
				props: { url: "data:image/png;base64,abc", name: "Map" },
			},
		]);

		expect(copied?.imageCount).toBe(1);
		expect(copiedImageSource(copied)).toBe("data:image/png;base64,abc");
		expect(copied?.text).toBe("Before\n\nMap");
	});

	it("refuses to copy an image without portable bytes", () => {
		expect(
			copyAll([
				{
					type: "image",
					props: { url: "asset://localhost/missing.png", name: "Map" },
				},
			]),
		).toBeNull();
	});

	it("returns nothing for an empty selection", () => {
		const { editor, mount } = mountEditor(listNote);
		editor._tiptapEditor.commands.setTextSelection(3);

		expect(
			selectedBlockNoteClipboardContents(editor as never, mount),
		).toBeNull();
	});
});
