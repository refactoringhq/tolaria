import { describe, expect, it } from "vitest";
import { APP_COMMAND_IDS } from "../../hooks/appCommandCatalog";
import { isCommandFor } from "./sharedNotesCommands";

const SHORTCUTS: string[] = Object.values(APP_COMMAND_IDS);

function lostTo(reader: "guest" | "visitor", ids: string[]): string[] {
	return ids.filter((id) => !isCommandFor(reader, id));
}

describe("isCommandFor", () => {
	it("leaves everything to people who open a whole vault", () => {
		expect(SHORTCUTS.filter((id) => !isCommandFor(null, id))).toEqual([]);
	});

	it.each(["guest", "visitor"] as const)(
		"lets a %s work on the note",
		(reader) => {
			expect(
				lostTo(reader, [
					"save-note",
					"undo-action",
					"find-in-note",
					"replace-in-note",
					"export-note-pdf",
					"toggle-table-of-contents",
					"set-note-width-wide",
					"switch-language-it-IT",
					"use-dark-mode",
					APP_COMMAND_IDS.fileSave,
					APP_COMMAND_IDS.editFindInNote,
					APP_COMMAND_IDS.viewCommandPalette,
				]),
			).toEqual([]);
		},
	);

	it.each(["guest", "visitor"] as const)(
		"keeps the vault itself from a %s",
		(reader) => {
			const ofTheVault = [
				"create-note",
				"delete-note",
				"archive-note",
				"toggle-favorite",
				"set-default-note-width-wide",
				"new-project",
				"list-project",
				"go-inbox",
				"toggle-raw-editor",
				"something-that-comes-later",
				APP_COMMAND_IDS.fileNewNote,
				APP_COMMAND_IDS.noteDelete,
				APP_COMMAND_IDS.noteArchive,
				APP_COMMAND_IDS.editToggleRawEditor,
				APP_COMMAND_IDS.viewAll,
			];

			expect(lostTo(reader, ofTheVault)).toEqual(ofTheVault);
		},
	);

	it("leaves the ways between notes and the settings to guests only", () => {
		const ofGuests = [
			"search-notes",
			"open-settings",
			APP_COMMAND_IDS.fileQuickOpen,
			APP_COMMAND_IDS.appSettings,
			APP_COMMAND_IDS.viewGoBack,
		];

		expect(lostTo("guest", ofGuests)).toEqual([]);
		expect(lostTo("visitor", ofGuests)).toEqual(ofGuests);
	});
});
