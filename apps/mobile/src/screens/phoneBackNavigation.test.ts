import { describe, expect, it } from "vitest";
import { phoneBackStep } from "./phoneBackNavigation";

describe("phoneBackStep", () => {
	it("closes an open sheet or modal before anything else", () => {
		for (const phoneState of [
			"editor",
			"list",
			"properties",
			"sidebar",
		] as const) {
			expect(
				phoneBackStep({
					modalOpen: true,
					phoneState,
					wikilinkHistoryLength: 2,
				}),
			).toBe("closeModal");
		}
	});

	it("shows the editor from the properties panel", () => {
		expect(
			phoneBackStep({
				modalOpen: false,
				phoneState: "properties",
				wikilinkHistoryLength: 1,
			}),
		).toBe("showEditor");
	});

	it("shows the previous note when the editor was reached through a wikilink", () => {
		expect(
			phoneBackStep({
				modalOpen: false,
				phoneState: "editor",
				wikilinkHistoryLength: 1,
			}),
		).toBe("previousNote");
	});

	it("shows the note list from the editor without wikilink history", () => {
		expect(
			phoneBackStep({
				modalOpen: false,
				phoneState: "editor",
				wikilinkHistoryLength: 0,
			}),
		).toBe("showList");
	});

	it("shows the note list from the sidebar", () => {
		expect(
			phoneBackStep({
				modalOpen: false,
				phoneState: "sidebar",
				wikilinkHistoryLength: 0,
			}),
		).toBe("showList");
	});

	it("exits the app from the note list and never opens the sidebar", () => {
		expect(
			phoneBackStep({
				modalOpen: false,
				phoneState: "list",
				wikilinkHistoryLength: 3,
			}),
		).toBe("exit");
	});
});
