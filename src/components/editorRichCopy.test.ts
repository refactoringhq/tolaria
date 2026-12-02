import { BlockNoteEditor } from "@blocknote/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheClipboardImageForCopy } from "./editorClipboardImageCache";
import {
	selectedEditorClipboardContents,
	selectedRichEditorRange,
} from "./editorRichCopy";
import { schema } from "./editorSchema";

function contentsFor(
	container: HTMLElement,
	selectRange: (range: Range) => void = (range) =>
		range.selectNodeContents(container),
) {
	const range = document.createRange();
	selectRange(range);
	return selectedEditorClipboardContents(range, container);
}

function expectDefined<T>(value: T | null): T {
	expect(value).not.toBeNull();
	return value as T;
}

function expectFlattenedText(
	copied: ReturnType<typeof selectedEditorClipboardContents>,
): void {
	const text = copied?.text ?? "";
	expect(text.includes("We left at dawn.")).toBe(true);
	expect(text.includes("Then it rained.")).toBe(true);
}

function expectFlattenedImageOrder(
	copied: ReturnType<typeof selectedEditorClipboardContents>,
): void {
	const html = copied?.html ?? "";
	expect((html.match(/<img\b/gu)?.length ?? 0) === 2).toBe(true);
	expect(html.indexOf("data:image/png") < html.indexOf("data:image/jpeg")).toBe(
		true,
	);
}

function expectEditorMarkupRemoved(
	copied: ReturnType<typeof selectedEditorClipboardContents>,
): void {
	const html = copied?.html ?? "";
	expect(html.indexOf("contenteditable") === -1).toBe(true);
}

afterEach(() => {
	vi.restoreAllMocks();
	mountedEditors.forEach((editor) => {
		editor.unmount();
	});
	mountedEditors.length = 0;
	document.body.innerHTML = "";
});

const mountedEditors: Array<{ unmount: () => void }> = [];

describe("selected editor clipboard contents", () => {
	it("serializes selected content with cached original image bytes", async () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML = '<p>Then it rained.</p><img src="asset:one">';
		document.body.append(container);
		const image = expectDefined(container.querySelector("img"));
		const dataUrl = "data:image/jpeg;base64,ZmFrZQ==";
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

		const copied = contentsFor(container);

		expect(copied?.text).toContain("Then it rained.");
		expect(copied?.html.includes(dataUrl)).toBe(true);
		expect(copied?.imageCount).toBe(1);
		expect(image.getAttribute("src")).toBe("asset:one");
		expect(document.querySelector("[contenteditable]")).toBeNull();
	});

	it("copies only the selected paragraph and image", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p>Earlier paragraph.</p><p>Then it rained.</p><img src="data:image/png;base64,abc"><p>Later paragraph.</p>';
		document.body.append(container);
		const paragraphs = container.querySelectorAll("p");
		const selectedParagraph = expectDefined(paragraphs[1] ?? null);
		const laterParagraph = expectDefined(paragraphs[2] ?? null);

		const copied = contentsFor(container, (range) => {
			range.setStartBefore(selectedParagraph);
			range.setEndBefore(laterParagraph);
		});

		expect(copied?.text).toContain("Then it rained.");
		expect(copied?.html.includes("data:image/png;base64,abc")).toBe(true);
		expect(copied?.text).not.toContain("Earlier paragraph.");
		expect(copied?.text).not.toContain("Later paragraph.");
	});

	it("flattens editor-only image wrappers while keeping both portable images", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<h1>Trip notes</h1><p>We left at dawn.</p><div contenteditable="false"><div><img src="data:image/png;base64,red" alt="Image A"></div></div><p>Then it rained.</p><div contenteditable="false"><div><img src="data:image/jpeg;base64,photo" alt="Image B"></div></div>';
		document.body.append(container);

		const copied = contentsFor(container);

		expectFlattenedText(copied);
		expectFlattenedImageOrder(copied);
		expectEditorMarkupRemoved(copied);
	});

	it("maps BlockNote select-all when the browser selection is hidden", () => {
		const mount = document.createElement("div");
		document.body.append(mount);
		const editor = BlockNoteEditor.create({
			schema,
			initialContent: [
				{ type: "heading", props: { level: 1 }, content: "Trip notes" },
				{ type: "paragraph", content: "We left at dawn." },
				{
					type: "image",
					props: { url: "data:image/png;base64,abc", name: "Image A" },
				},
				{ type: "paragraph", content: "Then it rained." },
			],
		});
		editor.mount(mount);
		mountedEditors.push(editor);
		editor._tiptapEditor.commands.selectAll();
		window.getSelection()?.removeAllRanges();
		const range = selectedRichEditorRange(editor, mount);
		expect(range).not.toBeNull();
		const copied = selectedEditorClipboardContents(expectDefined(range), mount);

		expect(copied?.text).toContain("Trip notes");
		expect(copied?.text).toContain("Then it rained.");
		expect(copied?.html.indexOf("data:image/png;base64,abc") !== -1).toBe(true);
	});

	it("refuses to serialize a selected image without portable bytes", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML = '<p>Text</p><img src="asset:unavailable">';
		document.body.append(container);

		expect(contentsFor(container)).toBeNull();
	});
});
