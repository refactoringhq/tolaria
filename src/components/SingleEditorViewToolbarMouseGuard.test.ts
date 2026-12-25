import { describe, expect, it, vi } from "vitest";
import { handleToolbarMouseDownCapture } from "./toolbarMouseDownGuard";

describe("toolbar mouse down guard", () => {
	it("allows toolbar action buttons to receive clicks", () => {
		const root = document.createElement("div");
		root.className = "bn-toolbar";
		const button = document.createElement("button");
		root.append(button);
		const preventDefault = vi.fn();

		handleToolbarMouseDownCapture({
			target: button,
			preventDefault,
		});

		expect(preventDefault).not.toHaveBeenCalled();
	});

	it("prevents editor focus changes on noninteractive toolbar surface", () => {
		const preventDefault = vi.fn();

		handleToolbarMouseDownCapture({
			target: document.createElement("div"),
			preventDefault,
		});

		expect(preventDefault).toHaveBeenCalledOnce();
	});

	it("keeps link toolbar controls on their existing focus-preserving path", () => {
		const root = document.createElement("div");
		root.className = "bn-toolbar bn-link-toolbar";
		const input = document.createElement("input");
		const button = document.createElement("button");
		root.append(input, button);

		const inputPreventDefault = vi.fn();
		handleToolbarMouseDownCapture({
			target: input,
			preventDefault: inputPreventDefault,
		});
		expect(inputPreventDefault).not.toHaveBeenCalled();

		const buttonPreventDefault = vi.fn();
		handleToolbarMouseDownCapture({
			target: button,
			preventDefault: buttonPreventDefault,
		});
		expect(buttonPreventDefault).toHaveBeenCalledOnce();
	});
});
