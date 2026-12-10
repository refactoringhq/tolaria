import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import { EditorView } from "@tiptap/pm/view";
import { describe, expect, it } from "vitest";
import { createCodeBlockLineNumberPlugin } from "./codeBlockLineNumbers";

const schema = new Schema({
	nodes: {
		doc: { content: "(paragraph | codeBlock)+" },
		text: { group: "inline" },
		paragraph: { content: "text*", toDOM: () => ["p", 0] },
		codeBlock: {
			code: true,
			content: "text*",
			toDOM: () => ["pre", ["code", 0]],
		},
	},
});

function renderCodeBlock(source: string) {
	const host = document.createElement("div");
	const content = source ? schema.text(source) : undefined;
	const doc = schema.node("doc", null, [
		schema.node("codeBlock", null, content),
	]);
	const state = EditorState.create({
		doc,
		plugins: [createCodeBlockLineNumberPlugin()],
	});
	const view = new EditorView(host, { state });
	return { host, view };
}

function renderNoteWithCodeBlock(source: string) {
	const doc = schema.node("doc", null, [
		schema.node("paragraph", null, schema.text("Heading")),
		schema.node("codeBlock", null, schema.text(source)),
	]);
	const host = document.createElement("div");
	const state = EditorState.create({
		doc,
		plugins: [createCodeBlockLineNumberPlugin()],
	});
	const view = new EditorView(host, { state });
	return { host, view };
}

describe("code block line numbers", () => {
	it("stores line numbers on one code-block gutter without changing source text", () => {
		const source = "one\ntwo\n\nthree\n";
		const { host, view } = renderCodeBlock(source);
		const gutter = host.querySelector<HTMLElement>("[data-code-line-numbers]");

		expect(gutter?.dataset.codeLineNumbers).toBe("1\n2\n3\n4\n5");
		expect(gutter?.getAttribute("aria-hidden")).toBe("true");
		expect(gutter?.getAttribute("contenteditable")).toBe("false");
		expect(host.querySelectorAll("[data-code-line-number]")).toHaveLength(0);
		expect(host.querySelector("code")?.textContent).toBe(source);

		view.destroy();
	});

	it("updates gutter line numbers through editor transactions", () => {
		const { host, view } = renderCodeBlock("one");
		const codeBlockStart = 1;

		view.dispatch(view.state.tr.insertText("\ntwo\nthree", codeBlockStart + 3));

		expect(
			host.querySelector<HTMLElement>("[data-code-line-numbers]")?.dataset
				.codeLineNumbers,
		).toBe("1\n2\n3");
		expect(host.querySelector("code")?.textContent).toBe("one\ntwo\nthree");

		view.destroy();
	});

	it("keeps its gutter decoration when text before a code block changes", () => {
		const { host, view } = renderNoteWithCodeBlock("one\ntwo\nthree");
		const before = host.querySelector("[data-code-line-numbers]");

		view.dispatch(view.state.tr.insertText("!", 2));

		const after = host.querySelector("[data-code-line-numbers]");
		expect(after).toBe(before);
		expect(after?.getAttribute("data-code-line-numbers")).toBe("1\n2\n3");
		view.destroy();
	});
});
