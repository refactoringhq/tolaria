import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mockInvoke } from "../mock-tauri";
import { makeEntry } from "../test-utils/noteListTestUtils";
import type { VaultEntry } from "../types";
import {
	markEditorContentApplied,
	registerHeadingRevealer,
	resetHeadingRevealStateForTests,
} from "../utils/wikilinkHeadingNavigation";
import { notifyNoteContentSaved } from "./headingRenameLinks";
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
		expect(reveal).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Next steps" }),
		);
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
		expect(reveal).toHaveBeenCalledWith(
			expect.objectContaining({ heading: "Setup" }),
		);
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

describe("heading rename link updates", () => {
	it("rewrites links in other notes when a heading is renamed", async () => {
		const plan = makeEntry({
			title: "Plan",
			path: "/vault/plan.md",
			filename: "plan.md",
		});
		const index = makeEntry({
			title: "Index",
			path: "/vault/index.md",
			filename: "index.md",
			outgoingLinks: ["Plan#Setup"],
		});
		vi.mocked(mockInvoke).mockImplementation(async (command: string) =>
			command === "get_note_content" ? "See [[Plan#Setup|setup]].\n" : "",
		);
		const config = makeConfig([plan, index]);
		renderHook(() => useNoteActions(config));

		notifyNoteContentSaved({
			path: plan.path,
			previousContent: "## Setup\n",
			content: "## Installation\n",
		});

		await waitFor(() =>
			expect(config.updateEntry).toHaveBeenCalledWith(index.path, {
				outgoingLinks: ["Plan#Installation"],
			}),
		);
		expect(mockInvoke).toHaveBeenCalledWith("save_note_content", {
			path: index.path,
			content: "See [[Plan#Installation|setup]].\n",
		});
		vi.mocked(mockInvoke).mockReset();
		vi.mocked(mockInvoke).mockResolvedValue("");
	});
});
