import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeEntry } from "../test-utils/noteListTestUtils";
import type { VaultEntry } from "../types";
import {
	markEditorContentApplied,
	registerHeadingRevealer,
	resetHeadingRevealStateForTests,
} from "../utils/wikilinkHeadingNavigation";
import { clearNoteContentCache } from "./noteContentCache";
import { type NoteActionsConfig, useNoteActions } from "./useNoteActions";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../mock-tauri", () => ({
	isTauri: vi.fn(() => false),
	addMockEntry: vi.fn(),
	updateMockContent: vi.fn(),
	trackMockChange: vi.fn(),
	mockInvoke: vi.fn().mockResolvedValue(""),
}));

function makeConfig(entries: VaultEntry[]): NoteActionsConfig {
	return {
		addEntry: vi.fn(),
		removeEntry: vi.fn(),
		entries,
		setToastMessage: vi.fn(),
		updateEntry: vi.fn(),
		vaultPath: "/vault",
	};
}

const reveal = vi.fn();
let unregisterRevealer: () => void = () => {};

beforeEach(() => {
	clearNoteContentCache();
	reveal.mockReset();
	unregisterRevealer = registerHeadingRevealer(reveal);
});

afterEach(() => {
	unregisterRevealer();
	resetHeadingRevealStateForTests();
});

describe("heading link navigation", () => {
	it("opens the note of a heading link and reveals the heading", async () => {
		const target = makeEntry({
			title: "Target Note",
			path: "/vault/target.md",
			filename: "target.md",
		});
		const { result } = renderHook(() => useNoteActions(makeConfig([target])));

		await act(async () => {
			await result.current.handleNavigateWikilink(
				"Target Note#Next steps|steps",
			);
		});
		markEditorContentApplied("/vault/target.md");

		expect(result.current.activeTabPath).toBe("/vault/target.md");
		expect(reveal).toHaveBeenCalledWith("Next steps");
	});

	it("reveals a same-note heading without leaving the note", async () => {
		const current = makeEntry({
			title: "Current",
			path: "/vault/current.md",
			filename: "current.md",
		});
		const { result } = renderHook(() => useNoteActions(makeConfig([current])));
		await act(async () => {
			await result.current.handleSelectNote(current);
		});
		markEditorContentApplied("/vault/current.md");

		await act(async () => {
			await result.current.handleNavigateWikilink("#Setup");
		});

		expect(result.current.activeTabPath).toBe("/vault/current.md");
		expect(reveal).toHaveBeenCalledWith("Setup");
	});

	it("offers to create the note, without the heading, when the note does not exist", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		const { result } = renderHook(() => useNoteActions(makeConfig([])));

		await act(async () => {
			await result.current.handleNavigateWikilink("Missing Note#Setup");
		});

		expect(result.current.tabs.at(0)?.entry.title).toBe("Missing Note");
		expect(reveal).not.toHaveBeenCalled();
		warn.mockRestore();
	});
});
