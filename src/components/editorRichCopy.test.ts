import { BlockNoteEditor } from "@blocknote/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheClipboardImageForCopy } from "./editorClipboardImageCache";
import {
	copySelectedRangeWithImages,
	selectedRichEditorRange,
} from "./editorRichCopy";
import { schema } from "./editorSchema";

type CopyObservation = {
	text: string;
	imageSources: string[];
	hasHeading: boolean;
	hasInlineWidth: boolean;
};

function captureCopyCommand(selection: Selection): () => CopyObservation {
	let copiedContent: CopyObservation = {
		text: "",
		imageSources: [],
		hasHeading: false,
		hasInlineWidth: false,
	};
	Object.defineProperty(document, "execCommand", {
		configurable: true,
		value: vi.fn(() => {
			const temporaryEditor = document.querySelector(
				'[aria-hidden="true"][contenteditable]',
			);
			copiedContent = {
				text: selection.toString(),
				imageSources: Array.from(
					temporaryEditor?.querySelectorAll<HTMLImageElement>("img") ?? [],
				).map((image) => image.getAttribute("src") ?? ""),
				hasHeading: temporaryEditor?.querySelector("h1") !== null,
				hasInlineWidth:
					temporaryEditor?.querySelector('[style*="width: 1px"]') !== null,
			};
			return true;
		}),
	});
	return () => copiedContent;
}

function required<T>(value: T | null | undefined, description: string): T {
	if (value === null || value === undefined)
		throw new Error(`${description} is missing`);
	return value;
}

describe("copy selected editor content with images", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		Reflect.deleteProperty(document, "execCommand");
		document.body.innerHTML = "";
	});

	it("copies selected content with cached image bytes and restores the editor selection", async () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML = '<p>Then it rained.</p><img src="asset:one">';
		document.body.append(container);
		const image = container.querySelector("img");
		if (!image) throw new Error("clipboard image fixture is incomplete");
		const dataUrl = "data:image/png;base64,ZmFrZQ==";
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response(new Blob(["image"]), { status: 200 }),
		);
		vi.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(
			function (this: FileReader) {
				Object.defineProperty(this, "result", { value: dataUrl });
				this.onload?.(new ProgressEvent("load"));
			},
		);
		await cacheClipboardImageForCopy(image);

		const range = document.createRange();
		range.selectNodeContents(container);
		const selection = window.getSelection();
		if (!selection) throw new Error("browser selection is unavailable");
		selection.addRange(range);
		const copiedContent = captureCopyCommand(selection);

		expect(copySelectedRangeWithImages(range, container, selection)).toBe(true);
		expect(copiedContent().text.includes("Then it rained.")).toBe(true);
		expect(copiedContent().imageSources).toContain(dataUrl);
		expect(image.getAttribute("src")).toBe("asset:one");
		expect(selection.toString()).toBe("Then it rained.");
		expect(document.querySelector("[contenteditable]")).toBeNull();
	});

	it("copies only the selected paragraph and image", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p>Earlier paragraph.</p><p>Then it rained.</p><img src="data:image/png;base64,abc"><p>Later paragraph.</p>';
		document.body.append(container);
		const paragraphs = container.querySelectorAll("p");
		const selectedParagraph = required(paragraphs[1], "selected paragraph");
		const laterParagraph = required(paragraphs[2], "later paragraph");
		required(container.querySelector("img"), "selected image");
		const range = document.createRange();
		range.setStartBefore(selectedParagraph);
		range.setEndBefore(laterParagraph);
		const selection = window.getSelection();
		if (!selection) throw new Error("browser selection is unavailable");
		selection.addRange(range);
		const copiedContent = captureCopyCommand(selection);

		expect(copySelectedRangeWithImages(range, container, selection)).toBe(true);
		expect(copiedContent().text.includes("Then it rained.")).toBe(true);
		expect(copiedContent().imageSources).toContain("data:image/png;base64,abc");
		expect(copiedContent().text.includes("Earlier paragraph.")).toBe(false);
		expect(copiedContent().text.includes("Later paragraph.")).toBe(false);
	});

	it("copies a BlockNote select-all when the browser selection is hidden", () => {
		const mount = document.createElement("div");
		document.body.append(mount);
		const editor = BlockNoteEditor.create({
			schema,
			initialContent: [
				{
					type: "heading",
					props: { level: 1 },
					content: "Trip notes",
				},
				{ type: "paragraph", content: "We left at dawn." },
				{
					type: "image",
					props: { url: "data:image/png;base64,abc", name: "Image A" },
				},
				{ type: "paragraph", content: "Then it rained." },
			],
		});
		editor.mount(mount);
		try {
			editor._tiptapEditor.commands.selectAll();
			window.getSelection()?.removeAllRanges();
			const range = selectedRichEditorRange(editor, mount);
			const selection = required(window.getSelection(), "browser selection");
			expect(range).not.toBeNull();
			if (!range) throw new Error("BlockNote selection did not map to a range");
			const copiedContent = captureCopyCommand(selection);

			expect(copySelectedRangeWithImages(range, mount, selection)).toBe(true);
			expect(copiedContent().text.includes("Trip notes")).toBe(true);
			expect(copiedContent().text.includes("Then it rained.")).toBe(true);
			expect(copiedContent().imageSources).toContain(
				"data:image/png;base64,abc",
			);
			expect(copiedContent().hasHeading).toBe(true);
			expect(copiedContent().hasInlineWidth).toBe(false);
		} finally {
			editor.unmount();
			mount.remove();
		}
	});
});
