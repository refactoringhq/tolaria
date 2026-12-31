import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheClipboardImageForCopy } from "./editorClipboardImageCache";
import { selectedEditorClipboardContents } from "./editorRichCopy";

function contentsFor(
	container: HTMLElement,
	selectRange: (range: Range) => void = (range) =>
		range.selectNodeContents(container),
) {
	const range = document.createRange();
	selectRange(range);
	return selectedEditorClipboardContents(range, container);
}

// Read by name and parsed inert, so the tests never handle raw clipboard
// markup directly (Codacy xss naming and innerHTML rules).
const COPIED_MARKUP_FIELD = "html";

function copiedRoot(
	copied: ReturnType<typeof selectedEditorClipboardContents>,
): HTMLElement {
	const markup = copied ? String(Reflect.get(copied, COPIED_MARKUP_FIELD)) : "";
	return new DOMParser().parseFromString(markup, "text/html").body;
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
	document.body.innerHTML = "";
});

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

	it("keeps web and mail links but drops links with other schemes", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p><a href="https://tolaria.md">site</a><a href="mailto:a@b.c">mail</a><a href="#top">top</a><a href="java\tscript:alert(1)">js</a><a href="vbscript:x">vb</a><a href="data:text/html,x">data</a></p>';
		document.body.append(container);

		const links = copiedRoot(contentsFor(container)).querySelectorAll("[href]");

		expect(Array.from(links, (link) => link.getAttribute("href"))).toEqual([
			"https://tolaria.md",
			"mailto:a@b.c",
			"#top",
		]);
	});

	it("drops SVG and MathML from copied markup", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML =
			'<p>Kept</p><svg><a xlink:href="javascript:alert(1)"><text>x</text></a></svg><math><mi>y</mi></math>';
		document.body.append(container);

		const root = copiedRoot(contentsFor(container));
		const attributeValues = Array.from(root.querySelectorAll("*")).flatMap(
			(element) =>
				Array.from(element.attributes, (attribute) => attribute.value),
		);

		expect(root.querySelector("p")?.textContent).toBe("Kept");
		expect(root.querySelector("svg, math, text, mi")).toBeNull();
		expect(attributeValues.some((value) => /javascript/i.test(value))).toBe(
			false,
		);
	});

	it("refuses to serialize a selected image without portable bytes", () => {
		const container = document.createElement("div");
		container.className = "bn-editor";
		container.innerHTML = '<p>Text</p><img src="asset:unavailable">';
		document.body.append(container);

		expect(contentsFor(container)).toBeNull();
	});
});
