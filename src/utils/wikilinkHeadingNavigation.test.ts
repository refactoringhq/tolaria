import { afterEach, describe, expect, it, vi } from "vitest";
import {
	markEditorContentApplied,
	registerHeadingRevealer,
	requestHeadingReveal,
	resetHeadingRevealStateForTests,
} from "./wikilinkHeadingNavigation";

afterEach(() => {
	resetHeadingRevealStateForTests();
	vi.useRealTimers();
});

describe("heading reveal handoff", () => {
	it("reveals right away when the note is already in the editor", () => {
		const reveal = vi.fn();
		registerHeadingRevealer(reveal);
		markEditorContentApplied("/vault/plan.md");

		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });

		expect(reveal).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Setup" }),
		);
	});

	it("waits until the target note reaches the editor", () => {
		const reveal = vi.fn();
		registerHeadingRevealer(reveal);
		markEditorContentApplied("/vault/index.md");

		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });
		expect(reveal).not.toHaveBeenCalled();

		markEditorContentApplied("/vault/plan.md");
		expect(reveal).toHaveBeenCalledTimes(1);
		expect(reveal).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Setup" }),
		);

		markEditorContentApplied("/vault/plan.md");
		expect(reveal).toHaveBeenCalledTimes(1);
	});

	it("waits for an editor to register", () => {
		markEditorContentApplied("/vault/plan.md");
		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });

		const reveal = vi.fn();
		const unregister = registerHeadingRevealer(reveal);

		expect(reveal).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Setup" }),
		);
		unregister();
	});

	it("drops a request that was never fulfilled in time", () => {
		vi.useFakeTimers();
		const reveal = vi.fn();
		registerHeadingRevealer(reveal);

		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });
		vi.advanceTimersByTime(6000);
		markEditorContentApplied("/vault/plan.md");

		expect(reveal).not.toHaveBeenCalled();
	});

	it("ignores a stale unregister from a replaced editor", () => {
		const first = vi.fn();
		const second = vi.fn();
		const unregisterFirst = registerHeadingRevealer(first);
		registerHeadingRevealer(second);
		unregisterFirst();

		markEditorContentApplied("/vault/plan.md");
		requestHeadingReveal({ path: "/vault/plan.md", heading: "Setup" });

		expect(second).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Setup" }),
		);
		expect(first).not.toHaveBeenCalled();
	});
});
