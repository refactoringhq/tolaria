import { describe, expect, it, vi } from "vitest";
import { handleToolbarMouseDownCapture } from "./toolbarMouseDownGuard";

describe("toolbar mouse down guard", () => {
	it("allows toolbar action buttons to receive clicks", () => {
		const preventDefault = vi.fn();

		handleToolbarMouseDownCapture({
			target: document.createElement("button"),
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
});
