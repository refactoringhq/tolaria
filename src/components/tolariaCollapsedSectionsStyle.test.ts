import { afterEach, describe, expect, it } from "vitest";
import type { CollapsedSectionRenderState } from "./tolariaCollapsedSectionsModel";
import {
	removeCollapsedSectionStyle,
	syncCollapsedSectionStyle,
} from "./tolariaCollapsedSectionsStyle";

function mountEditorElement() {
	const container = document.createElement("div");
	container.className = "editor__blocknote-container";
	const editorElement = document.createElement("div");
	editorElement.className = "bn-editor";
	container.appendChild(editorElement);
	document.body.appendChild(container);
	return editorElement;
}

function renderState(
	collapsedHeadingIds: string[],
	hiddenBlockIds: string[],
): CollapsedSectionRenderState {
	return {
		collapsedHeadingIds: new Set(collapsedHeadingIds),
		hiddenBlockIds: new Set(hiddenBlockIds),
	};
}

function collapsedSectionStyle() {
	const styleElement = document.head.querySelector(
		"style[data-tolaria-collapsed-sections]",
	);
	if (!(styleElement instanceof HTMLStyleElement))
		throw new Error("no collapsed section style");
	return styleElement;
}

function watchStyleWrites(styleElement: HTMLStyleElement) {
	const observer = new MutationObserver(() => undefined);
	observer.observe(styleElement, {
		characterData: true,
		childList: true,
		subtree: true,
	});
	return () => {
		const writes = observer.takeRecords().length;
		observer.disconnect();
		return writes;
	};
}

describe("syncCollapsedSectionStyle", () => {
	let editorElement: HTMLElement;

	afterEach(() => {
		removeCollapsedSectionStyle(editorElement);
		document.body.innerHTML = "";
	});

	it("hides the blocks of a collapsed section", () => {
		editorElement = mountEditorElement();
		syncCollapsedSectionStyle(
			editorElement,
			renderState(["heading"], ["hidden-a", "hidden-b"]),
		);

		const styleText = collapsedSectionStyle().textContent ?? "";
		expect(styleText).toContain('.bn-block-outer[data-id="hidden-a"]');
		expect(styleText).toContain('.bn-block-outer[data-id="hidden-b"]');
		expect(styleText).toContain("display: none !important;");
	});

	it("hides blocks marked by the editor with one rule, whatever their number", () => {
		editorElement = mountEditorElement();
		const hiddenBlockIds = Array.from(
			{ length: 750 },
			(_, index) => `hidden-${index}`,
		);
		syncCollapsedSectionStyle(
			editorElement,
			renderState(["heading"], hiddenBlockIds),
			"decorated",
		);

		const styleText = collapsedSectionStyle().textContent ?? "";
		expect(styleText).toContain(
			".bn-block-outer[data-tolaria-collapsed-hidden] {\ndisplay: none !important;\n}",
		);
		expect(styleText).not.toContain("hidden-0");
	});

	it("escapes control characters in block ids so they cannot end the selector string", () => {
		editorElement = mountEditorElement();
		syncCollapsedSectionStyle(
			editorElement,
			renderState([], ["line\nfeed\fnul\u0000"]),
		);

		const styleText = collapsedSectionStyle().textContent ?? "";
		expect(styleText).toContain('[data-id="line\\a feed\\c nul\\0 "]');
		expect(styleText).not.toContain("\f");
	});

	it("escapes quotes and backslashes in block ids", () => {
		editorElement = mountEditorElement();
		syncCollapsedSectionStyle(
			editorElement,
			renderState([], ['say "hi" \\ bye']),
		);

		expect(collapsedSectionStyle().textContent).toContain(
			'[data-id="say \\"hi\\" \\\\ bye"]',
		);
	});

	// TOL-689: every key in a note with a folded heading re-ran this sync. Rewriting the same
	// stylesheet made WebKit restyle the whole note, about 9 s per key at 2,500 blocks.
	it("leaves the stylesheet untouched when the folded blocks did not change", () => {
		editorElement = mountEditorElement();
		syncCollapsedSectionStyle(
			editorElement,
			renderState(["heading"], ["hidden-a", "hidden-b"]),
		);
		const styleWrites = watchStyleWrites(collapsedSectionStyle());

		syncCollapsedSectionStyle(
			editorElement,
			renderState(["heading"], ["hidden-a", "hidden-b"]),
		);

		expect(styleWrites()).toBe(0);
	});

	it("rewrites the stylesheet when a section is folded or unfolded", () => {
		editorElement = mountEditorElement();
		syncCollapsedSectionStyle(
			editorElement,
			renderState(["heading"], ["hidden-a"]),
		);
		const styleWrites = watchStyleWrites(collapsedSectionStyle());

		syncCollapsedSectionStyle(editorElement, renderState([], []));

		expect(styleWrites()).toBeGreaterThan(0);
		expect(collapsedSectionStyle().textContent).toBe("");
	});
});
