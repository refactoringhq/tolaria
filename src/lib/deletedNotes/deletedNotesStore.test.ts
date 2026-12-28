import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { deletedNote } from "./deletedNotes.testUtils";
import {
	closeDeletedNote,
	deletedNotesChanged,
	showDeletedNote,
	shownDeletedNote,
	useDeletedNotesChanges,
	useShownDeletedNote,
} from "./deletedNotesStore";

const VENUES = deletedNote({ path: "workshops/venue-shortlist.md" });

describe("deletedNotesStore", () => {
	afterEach(() => act(closeDeletedNote));

	it("tells which deleted note stands in the editor's place", () => {
		const { result } = renderHook(() => useShownDeletedNote());
		expect(result.current).toBeNull();

		act(() => showDeletedNote(VENUES));
		expect(result.current).toBe(VENUES);
		expect(shownDeletedNote()).toBe(VENUES);

		act(closeDeletedNote);
		expect(result.current).toBeNull();
	});

	it("counts what was deleted or came back, so that the list is read again", () => {
		const { result } = renderHook(() => useDeletedNotesChanges());
		const before = result.current;

		act(deletedNotesChanged);

		expect(result.current).toBe(before + 1);
	});
});
