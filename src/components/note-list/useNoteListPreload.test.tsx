import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prefetchNoteContent } from "../../hooks/useTabManagement";
import type { VaultEntry } from "../../types";
import { useNoteListPreload } from "./useNoteListPreload";

vi.mock("../../hooks/useTabManagement", () => ({
	prefetchNoteContent: vi.fn(),
}));

function makeEntry(path: string): VaultEntry {
	return {
		path,
		filename: path,
		title: path,
		isA: "Note",
		aliases: [],
		belongsTo: [],
		relatedTo: [],
		status: "Active",
		archived: false,
		modifiedAt: 0,
		createdAt: 0,
		fileSize: 32,
		snippet: "",
		wordCount: 0,
		relationships: {},
		icon: null,
		color: null,
		order: null,
		sidebarLabel: null,
		template: null,
		sort: null,
		view: null,
		visible: null,
		organized: false,
		favorite: false,
		favoriteIndex: null,
		listPropertiesDisplay: [],
		outgoingLinks: [],
		properties: {},
		hasH1: false,
		fileKind: "markdown",
	};
}

describe("useNoteListPreload", () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.clearAllMocks();
	});

	it("prepares parsed blocks for every nearby note so rich-editor clicks use warmed content", async () => {
		vi.useFakeTimers();
		const entries = ["a.md", "b.md", "c.md", "d.md"].map(makeEntry);
		renderHook(() => useNoteListPreload(entries, "b.md"));

		await act(async () => {
			await vi.advanceTimersByTimeAsync(350 + 180 * 3);
		});

		expect(prefetchNoteContent).toHaveBeenCalledTimes(3);
		const calls = vi.mocked(prefetchNoteContent).mock.calls;
		expect(calls[0]?.[1]).toEqual({ parsedBlockPreload: true });
		for (const [entry, options] of calls.slice(1)) {
			expect(entry.path).not.toBe("b.md");
			expect(options).toEqual({ parsedBlockPreload: true });
		}
	});

	it("does not warm unrelated notes when the selected note is outside the visible list", async () => {
		vi.useFakeTimers();
		const entries = ["a.md", "b.md", "c.md"].map(makeEntry);
		renderHook(() => useNoteListPreload(entries, "new-note.md"));

		await act(async () => {
			await vi.advanceTimersByTimeAsync(2_000);
		});

		expect(prefetchNoteContent).not.toHaveBeenCalled();
	});

	it("does not warm nearby notes while the selected note is still empty", async () => {
		vi.useFakeTimers();
		const newNote = { ...makeEntry("new-note.md"), fileSize: 0 };
		const entries = [newNote, makeEntry("a.md"), makeEntry("b.md")];
		renderHook(() => useNoteListPreload(entries, newNote.path));

		await act(async () => {
			await vi.advanceTimersByTimeAsync(2_000);
		});

		expect(prefetchNoteContent).not.toHaveBeenCalled();
	});
});
