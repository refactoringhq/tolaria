import { beforeEach, describe, expect, it, vi } from "vitest";
import { trackEvent } from "../telemetry";
import { deletedNote } from "./deletedNotes.testUtils";
import {
	trackDeletedNoteRestored,
	trackDeletedNotesOpened,
	trackDeletionUndone,
} from "./deletedNotesAnalytics";

vi.mock("../telemetry", () => ({ trackEvent: vi.fn() }));

const NOTE = deletedNote({ deletedAt: "2026-12-26T10:00:00.000Z" });

describe("analytics of deleted notes", () => {
	beforeEach(() => vi.mocked(trackEvent).mockClear());

	it("counts the notes that came back with Undo", () => {
		trackDeletionUndone({ count: 2 });
		expect(trackEvent).toHaveBeenCalledWith("note_delete_undone", { count: 2 });
	});

	it("counts the notes in the opened list", () => {
		trackDeletedNotesOpened({ count: 3 });
		expect(trackEvent).toHaveBeenCalledWith("deleted_notes_opened", {
			count: 3,
		});
	});

	it.each([
		["2026-12-26T10:00:05.000Z", 0],
		["2026-12-28T09:59:59.000Z", 1],
		["2026-12-28T10:00:00.000Z", 2],
		// The clock of the browser is behind the server's.
		["2026-12-26T09:59:00.000Z", 0],
	])(
		"says how old a restored note's deletion is, and nothing of the note (%s)",
		(now, age) => {
			trackDeletedNoteRestored(NOTE, new Date(now));
			expect(trackEvent).toHaveBeenCalledWith("deleted_note_restored", {
				age_days: age,
			});
		},
	);
});
