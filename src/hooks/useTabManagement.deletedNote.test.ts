import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deletedNote } from "../lib/deletedNotes/deletedNotes.testUtils";
import {
	closeDeletedNote,
	showDeletedNote,
	shownDeletedNote,
} from "../lib/deletedNotes/deletedNotesStore";
import { makeEntry } from "../test-utils/noteListTestUtils";
import { useTabManagement } from "./useTabManagement";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../mock-tauri", () => ({
	isTauri: vi.fn(() => false),
	mockInvoke: vi.fn().mockResolvedValue("# Notes"),
}));

const PLAN = makeEntry({ path: "plan.md", title: "Plan" });
const AGENDA = makeEntry({ path: "agenda.md", title: "Agenda" });

/** The plan is open, and a deleted note stands before it. */
async function openPlanBehindDeletedNote() {
	const { result } = renderHook(() => useTabManagement());
	await act(() => result.current.handleSelectNote(PLAN));
	act(() => showDeletedNote(deletedNote()));
	return result;
}

describe("a deleted note in the editor's place (TOL-642)", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		act(closeDeletedNote);
	});

	it("makes room for a note that is opened, also for the one behind it", async () => {
		const tabs = await openPlanBehindDeletedNote();

		await act(() => tabs.current.handleSelectNote(PLAN));

		expect(shownDeletedNote()).toBeNull();
	});

	it("makes room for a new note and for the next one of the keyboard", async () => {
		const tabs = await openPlanBehindDeletedNote();

		act(() => tabs.current.openTabWithContent(AGENDA, "# Agenda"));
		expect(shownDeletedNote()).toBeNull();

		act(() => showDeletedNote(deletedNote()));
		await act(() => tabs.current.handleReplaceActiveTab(PLAN));
		expect(shownDeletedNote()).toBeNull();
	});

	it("stays when the note behind it is only read again", async () => {
		const tabs = await openPlanBehindDeletedNote();

		await act(() => tabs.current.handleReplaceActiveTab(PLAN));

		expect(shownDeletedNote()).not.toBeNull();
	});
});
