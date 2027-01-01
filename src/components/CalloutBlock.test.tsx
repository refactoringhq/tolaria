import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../lib/telemetry";
import { CALLOUT_BLOCK_TYPE } from "../utils/calloutMarkdown";
import { CalloutBlock, type CalloutBlockEditor } from "./CalloutBlock";

vi.mock("../lib/telemetry", () => ({ trackEvent: vi.fn() }));

function renderCallout(props: { calloutType: string; title: string }) {
	const block = { id: "callout-1", props, type: CALLOUT_BLOCK_TYPE };
	const editor: CalloutBlockEditor = { updateBlock: vi.fn() };
	const view = render(
		<CalloutBlock block={block} contentRef={() => undefined} editor={editor} />,
	);
	return { editor, view };
}

function openStyleMenu() {
	fireEvent.keyDown(
		screen.getByRole("button", { name: "Change callout style" }),
		{ key: "Enter" },
	);
}

describe("CalloutBlock", () => {
	beforeEach(() => {
		vi.mocked(trackEvent).mockClear();
	});

	it("keeps the existing heading and color family for a callout", () => {
		const { view } = renderCallout({
			calloutType: "warning",
			title: "Careful",
		});

		expect(
			view.container.querySelector(".tolaria-callout--warning"),
		).toHaveAttribute("data-callout-type", "warning");
		expect(screen.getByText("Careful")).toBeInTheDocument();
	});

	it("lists every callout style with the current one checked", () => {
		renderCallout({ calloutType: "tip", title: "" });
		openStyleMenu();

		const items = screen.getAllByRole("menuitemradio");
		expect(items).toHaveLength(13);
		expect(screen.getByRole("menuitemradio", { name: "Tip" })).toHaveAttribute(
			"aria-checked",
			"true",
		);
		expect(screen.getByRole("menuitemradio", { name: "Note" })).toHaveAttribute(
			"aria-checked",
			"false",
		);
	});

	it("checks the canonical style when the callout uses an alias", () => {
		renderCallout({ calloutType: "hint", title: "" });
		openStyleMenu();

		expect(screen.getByRole("menuitemradio", { name: "Tip" })).toHaveAttribute(
			"aria-checked",
			"true",
		);
	});

	it("changes the callout style and keeps the title", () => {
		const { editor } = renderCallout({
			calloutType: "note",
			title: "Heads up",
		});
		openStyleMenu();
		fireEvent.click(screen.getByRole("menuitemradio", { name: "Danger" }));

		expect(editor.updateBlock).toHaveBeenCalledWith("callout-1", {
			props: { calloutType: "danger", title: "Heads up" },
			type: CALLOUT_BLOCK_TYPE,
		});
		expect(trackEvent).toHaveBeenCalledWith("editor_callout_style_changed", {
			type: "danger",
		});
	});

	it("does not rewrite the note when the current style is picked again", () => {
		const { editor } = renderCallout({ calloutType: "tip", title: "" });
		openStyleMenu();
		fireEvent.click(screen.getByRole("menuitemradio", { name: "Tip" }));

		expect(editor.updateBlock).not.toHaveBeenCalled();
	});

	it("keeps an alias marker when its canonical style is picked", () => {
		const { editor } = renderCallout({ calloutType: "hint", title: "" });
		openStyleMenu();
		fireEvent.click(screen.getByRole("menuitemradio", { name: "Tip" }));

		expect(editor.updateBlock).not.toHaveBeenCalled();
		expect(trackEvent).not.toHaveBeenCalled();
	});
});
