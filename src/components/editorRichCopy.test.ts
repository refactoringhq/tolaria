import { BlockNoteEditor } from "@blocknote/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	cacheClipboardImageForCopy,
	richEditorClipboardPayload,
	selectedClipboardPayload,
} from "./editorRichCopy";
import { schema } from "./editorSchema";

function selectParagraphAndNextImage(
	editor: BlockNoteEditor<typeof schema>,
	text: string,
): void {
	let textStart = -1;
	let imageEnd = -1;
	editor._tiptapEditor.state.doc.descendants((node, position) => {
		if (node.type.name === "paragraph" && node.textContent === text) {
			textStart = position + 1;
		}
		if (node.type.name === "image") imageEnd = position + node.nodeSize;
	});
	if (textStart <= 0 || imageEnd <= textStart) {
		throw new Error("clipboard selection fixture is incomplete");
	}
	editor._tiptapEditor.commands.setTextSelection({
		from: textStart,
		to: imageEnd,
	});
}

function createImageNoteEditor() {
	const mount = document.createElement("div");
	document.body.append(mount);
	const editor = BlockNoteEditor.create({
		schema,
		initialContent: [
			{ type: "paragraph", content: "Earlier paragraph." },
			{ type: "paragraph", content: "Then it rained." },
			{
				type: "image",
				props: { url: "data:image/png;base64,abc", name: "Image B" },
			},
			{ type: "paragraph", content: "Later paragraph." },
		],
	});
	editor.mount(mount);
	return { editor, mount };
}

describe("selected clipboard payload", () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.body.innerHTML = "";
	});

	it("embeds cached bytes for selected images without mutating the note DOM", async () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p>Then it rained.</p><img src="asset:one"><p>After</p>';
		document.body.append(container);
		const image = container.querySelector("img");
		expect(image).not.toBeNull();
		if (!image) return;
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
		const payload = selectedClipboardPayload(
			range,
			container,
			"Then it rained. After",
		);

		expect(payload.html).toContain(dataUrl);
		expect(payload.html).toContain("Then it rained.");
		expect(payload.html).toContain("After");
		expect(payload.plainText).toBe("Then it rained. After");
		expect(image.getAttribute("src")).toBe("asset:one");

		const paragraph = container.querySelector("p");
		const trailingParagraph = container.querySelectorAll("p")[1];
		const partialRange = document.createRange();
		if (!paragraph || !trailingParagraph)
			throw new Error("clipboard fixtures are incomplete");
		partialRange.setStartBefore(paragraph);
		partialRange.setEndBefore(trailingParagraph);
		const partial = selectedClipboardPayload(
			partialRange,
			container,
			"Then it rained.",
		);
		expect(partial.html).toContain(dataUrl);
		expect(partial.html).toContain("Then it rained.");
		expect(partial.html).not.toContain("After");
		expect(partial.plainText).toBe("Then it rained.");
	});

	it("serializes a full BlockNote selection when the browser range is hidden", () => {
		const { editor, mount } = createImageNoteEditor();
		try {
			editor._tiptapEditor.commands.selectAll();
			window.getSelection()?.removeAllRanges();
			const payload = richEditorClipboardPayload(editor, mount);
			expect(payload?.html).toContain("Then it rained.");
			expect(payload?.html).toContain("data:image/png;base64,abc");
			expect(payload?.plainText).toContain("Then it rained.");
			expect(payload?.plainText).not.toContain("![](");
		} finally {
			editor.unmount();
			mount.remove();
		}
	});

	it("keeps a text and image subset together without neighboring blocks", () => {
		const { editor, mount } = createImageNoteEditor();
		try {
			selectParagraphAndNextImage(editor, "Then it rained.");
			const payload = richEditorClipboardPayload(editor, mount);
			expect(payload?.html).toContain("Then it rained.");
			expect(payload?.html).toContain("data:image/png;base64,abc");
			expect(payload?.plainText).toContain("Then it rained.");
			expect(payload?.plainText).not.toContain("![](");
			expect(payload?.html).not.toContain("Earlier paragraph.");
			expect(payload?.html).not.toContain("Later paragraph.");
		} finally {
			editor.unmount();
			mount.remove();
		}
	});
});
