import { describe, expect, it } from "vitest";
import { SERVER_COMMITTER_NAME } from "../../../packages/protocol/src/index";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { deletedNote } from "./deletedNotes.testUtils";
import {
	backText,
	type DeletionPeople,
	deletedText,
	deletionQuestion,
	deletionText,
	folderDeletionText,
	noDeletedNotesText,
	undoneText,
} from "./deletedNotesText";
import type { ReturnedNote } from "./keptNotes";

const WHEN = { now: new Date(2026, 11, 28, 12), locale: "en" } as const;
const OWNER: DeletionPeople = { me: "Nora Lindqvist", owner: "me" };
const MEMBER: DeletionPeople = { me: "Tim", owner: { name: "Nora Lindqvist" } };
const NOBODY: DeletionPeople = { me: null, owner: null };

function deletedBy(deletedBy: string) {
	const deletedAt = new Date(2026, 11, 26, 12).toISOString();
	return deletedNote({ deletedBy, deletedAt });
}

describe("who deleted a note", () => {
	it.each<[string, string, DeletionPeople]>([
		["Deleted by you on December 26", SERVER_COMMITTER_NAME, OWNER],
		["Deleted by Tim on December 26", "Tim", OWNER],
		["Deleted by Nora Lindqvist on December 26", SERVER_COMMITTER_NAME, MEMBER],
		["Deleted by you on December 26", "Tim", MEMBER],
		["Deleted on December 26", SERVER_COMMITTER_NAME, NOBODY],
		["Deleted by Tim on December 26", "Tim", NOBODY],
	])("is said as %s", (text, name, people) => {
		expect(deletionText(deletedBy(name), people, WHEN)).toBe(text);
	});

	it("comes with the year when it wasn't this one", () => {
		const nextYear = { ...WHEN, now: new Date(2027, 0, 2, 12) };
		expect(deletionText(deletedBy("Tim"), OWNER, nextYear)).toBe(
			"Deleted by Tim on December 26, 2026",
		);
	});
});

describe("the question before a deletion", () => {
	it("names the note, and for how long it can be restored", () => {
		expect(
			deletionQuestion(["venue-shortlist"], { months: 12, locale: "en" }),
		).toEqual({
			title: "Delete “venue-shortlist”?",
			message:
				"You can restore it from Recently deleted for the next 12 months.",
			confirmLabel: "Delete note",
			cancelLabel: "Cancel",
			restorable: true,
		});
	});

	it("names no period where there is none", () => {
		const { message } = deletionQuestion(["venue-shortlist"], {
			months: null,
			locale: "en",
		});
		expect(message).toBe("You can restore it from Recently deleted.");
	});

	it("counts several notes", () => {
		expect(deletionQuestion(["a", "b"], { months: 12, locale: "en" })).toEqual({
			title: "Delete 2 notes?",
			message:
				"You can restore them from Recently deleted for the next 12 months.",
			confirmLabel: "Delete notes",
			cancelLabel: "Cancel",
			restorable: true,
		});
		expect(
			deletionQuestion(["a", "b"], { months: null, locale: "en" }).message,
		).toBe("You can restore them from Recently deleted.");
	});

	it("tells of a folder what can be restored, and what can't", () => {
		expect(folderDeletionText({ months: 12, locale: "en" })).toBe(
			"You can restore its notes from Recently deleted for the next 12 months. Other files in it are gone for good.",
		);
		expect(folderDeletionText({ months: null, locale: "en" })).toBe(
			"You can restore its notes from Recently deleted. Other files in it are gone for good.",
		);
	});
});

describe("the words after a deletion", () => {
	it("name the note, or count the notes", () => {
		expect(deletedText(["venue-shortlist"], "en")).toBe(
			"“venue-shortlist” deleted",
		);
		expect(deletedText(["a", "b", "c"], "en")).toBe("3 notes deleted");
	});

	it.each([
		["“venue-shortlist” is back in workshops", "workshops/venue-shortlist.md"],
		["“venue-shortlist” is back in 2026", "workshops/2026/venue-shortlist.md"],
		["“venue-shortlist” is back", "venue-shortlist.md"],
	])("say %s", (text, path) => {
		expect(backText({ title: "venue-shortlist", path }, "en")).toBe(text);
	});

	it("say how far back an empty list goes", () => {
		expect(noDeletedNotesText(12, "en")).toBe(
			"Nothing deleted in the last 12 months",
		);
		expect(noDeletedNotesText(null, "en")).toBe("No deleted notes");
	});
});

describe("the words after an Undo", () => {
	const OLD_PATH = "workshops/venue-shortlist.md";

	function returned(path = OLD_PATH): ReturnedNote {
		const entry = makeEntry({ path, title: "venue-shortlist" });
		return { entry, content: "", oldPath: OLD_PATH };
	}

	it("say where the note is", () => {
		expect(undoneText([returned()], 1, "en")).toBe(
			"“venue-shortlist” is back in workshops",
		);
	});

	it("say that it is a copy when something else took its place", () => {
		const copy = "workshops/venue-shortlist (conflict).md";
		expect(undoneText([returned(copy)], 1, "en")).toEqual({
			text: "There is a note in its place now, so “venue-shortlist” is back as a copy.",
		});
	});

	it("count several notes", () => {
		expect(undoneText([returned(), returned()], 2, "en")).toBe(
			"2 notes are back",
		);
	});

	it("lead to the deleted notes when some stay deleted", () => {
		expect(undoneText([], 1, "en")).toEqual({
			text: "Undo didn’t work. You can restore the note from Recently deleted.",
		});
		expect(undoneText([returned()], 2, "en")).toEqual({
			text: "Undo didn’t work for every note. You can restore the others from Recently deleted.",
		});
	});
});
