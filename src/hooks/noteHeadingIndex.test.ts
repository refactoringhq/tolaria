import { afterEach, describe, expect, it, vi } from "vitest";
import { cacheNoteContent, clearNoteContentCache } from "./noteContentCache";
import {
	knownNoteHeadings,
	loadNoteHeadings,
	resetNoteHeadingIndexForTests,
} from "./noteHeadingIndex";

const read = vi.hoisted(() => vi.fn());

vi.mock("../lib/vaultBackend", async (importOriginal) => ({
	...(await importOriginal<typeof import("../lib/vaultBackend")>()),
	createVaultBackend: () => ({ files: { read } }),
}));

afterEach(() => {
	resetNoteHeadingIndexForTests();
	clearNoteContentCache();
	read.mockReset();
});

describe("note heading index", () => {
	it("reads a note once even when asked twice at the same time", async () => {
		read.mockResolvedValue({ content: "# Plan\n## Setup\n" });
		const note = { path: "/vault/plan.md" };

		const [first, second] = await Promise.all([
			loadNoteHeadings(note),
			loadNoteHeadings(note),
		]);

		expect(first).toEqual(["Plan", "Setup"]);
		expect(second).toEqual(["Plan", "Setup"]);
		expect(read).toHaveBeenCalledTimes(1);
	});

	it("follows saved note content", () => {
		knownNoteHeadings("/vault/plan.md");

		cacheNoteContent("/vault/plan.md", "## Deploy\n");

		expect(knownNoteHeadings("/vault/plan.md")).toEqual(["Deploy"]);
	});

	it("uses cached note content before reading the file", async () => {
		cacheNoteContent("/vault/plan.md", "## Cached\n");
		resetNoteHeadingIndexForTests();

		expect(await loadNoteHeadings({ path: "/vault/plan.md" })).toEqual([
			"Cached",
		]);
		expect(read).not.toHaveBeenCalled();
	});

	it("treats an unreadable note as having no headings and reads it again later", async () => {
		read.mockRejectedValueOnce(new Error("gone"));
		read.mockResolvedValueOnce({ content: "## Back\n" });
		const note = { path: "/vault/plan.md" };

		expect(await loadNoteHeadings(note)).toEqual([]);
		expect(knownNoteHeadings(note.path)).toBeUndefined();
		expect(await loadNoteHeadings(note)).toEqual(["Back"]);
	});
});
