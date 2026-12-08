import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	markEditorContentApplied,
	requestHeadingReveal,
	resetHeadingRevealStateForTests,
} from "../utils/wikilinkHeadingNavigation";
import {
	findHeadingBlockId,
	type HeadingRevealEditor,
	revealHeadingWhenReady,
	useWikilinkHeadingReveal,
} from "./wikilinkHeadingReveal";

function heading(id: string, text: string, children: unknown[] = []) {
	return {
		id,
		type: "heading",
		content: [
			{ type: "text", text: "🚀 " },
			{ type: "link", content: [{ type: "text", text }] },
		],
		children,
	};
}

function paragraph(id: string, text: string) {
	return {
		id,
		type: "paragraph",
		content: [{ type: "text", text }],
		children: [],
	};
}

function makeEditor(document: unknown[]) {
	const domElement = window.document.createElement("div");
	const scrollIntoView = vi.fn();
	for (const id of ["first", "second", "nested"]) {
		const block = window.document.createElement("div");
		block.dataset.id = id;
		block.scrollIntoView = scrollIntoView;
		domElement.appendChild(block);
	}
	const editor: HeadingRevealEditor = {
		document,
		domElement,
		focus: vi.fn(),
		setTextCursorPosition: vi.fn(),
	};
	return { editor, scrollIntoView };
}

afterEach(() => {
	resetHeadingRevealStateForTests();
	vi.useRealTimers();
});

describe("findHeadingBlockId", () => {
	it("finds the first heading whose text matches, ignoring emoji and case", () => {
		const blocks = [
			paragraph("p", "Setup"),
			heading("first", "Setup"),
			heading("second", "Setup"),
		];

		expect(findHeadingBlockId(blocks, "setup")).toBe("first");
	});

	it("finds headings nested in other blocks", () => {
		expect(
			findHeadingBlockId(
				[
					paragraph("p", "Intro"),
					{ id: "x", type: "paragraph", children: [heading("nested", "Deep")] },
				],
				"Deep",
			),
		).toBe("nested");
	});

	it("returns null when the heading is missing", () => {
		expect(
			findHeadingBlockId([heading("first", "Setup")], "Missing"),
		).toBeNull();
	});
});

describe("revealHeadingWhenReady", () => {
	it("places the cursor on the heading and scrolls it into view", () => {
		const { editor, scrollIntoView } = makeEditor([
			paragraph("p", "Intro"),
			heading("second", "Setup"),
		]);

		revealHeadingWhenReady(editor, "Setup");

		expect(editor.setTextCursorPosition).toHaveBeenCalledWith(
			"second",
			"start",
		);
		expect(editor.focus).toHaveBeenCalled();
		expect(scrollIntoView).toHaveBeenCalledWith({ block: "start" });
	});

	it("retries while the note is still mounting, then gives up", () => {
		vi.useFakeTimers();
		const document: unknown[] = [];
		const { editor } = makeEditor(document);

		revealHeadingWhenReady(editor, "Setup");
		document.push(heading("first", "Setup"));
		vi.advanceTimersByTime(60);

		expect(editor.setTextCursorPosition).toHaveBeenCalledWith("first", "start");
	});

	it("stops retrying when cancelled", () => {
		vi.useFakeTimers();
		const document: unknown[] = [];
		const { editor } = makeEditor(document);

		const cancel = revealHeadingWhenReady(editor, "Setup");
		cancel();
		document.push(heading("first", "Setup"));
		vi.advanceTimersByTime(5000);

		expect(editor.setTextCursorPosition).not.toHaveBeenCalled();
	});
});

describe("useWikilinkHeadingReveal", () => {
	it("reveals a requested heading once the note is in the editor", () => {
		const { editor } = makeEditor([heading("first", "Setup")]);
		const { unmount } = renderHook(() => useWikilinkHeadingReveal(editor));

		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });
		markEditorContentApplied("/vault/plan.md");

		expect(editor.setTextCursorPosition).toHaveBeenCalledWith("first", "start");
		unmount();
	});
});
