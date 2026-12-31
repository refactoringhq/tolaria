import { describe, expect, it } from "vitest";
import { APP_COMMAND_IDS } from "../../hooks/appCommandCatalog";
import { mayRunCommand } from "./changingCommands";
import { type ChangeRights, changeRights } from "./vaultAccess";

const SHORTCUTS: string[] = Object.values(APP_COMMAND_IDS);
const READING: ChangeRights = { vault: false, note: false };
const ONE_NOTE: ChangeRights = { vault: false, note: true };

function lostTo(rights: ChangeRights, ids: string[]): string[] {
	return ids.filter((id) => !mayRunCommand(rights, id)).sort();
}

describe("mayRunCommand", () => {
	it("leaves everything to people who may change the vault", () => {
		const owner = changeRights({ kind: "owner" }, null);

		expect(lostTo(owner, [...SHORTCUTS, "create-note", "new-project"])).toEqual(
			[],
		);
	});

	it("takes the menus' and shortcuts' changes away where a vault can only be read", () => {
		expect(lostTo(READING, SHORTCUTS)).toEqual([
			"edit-replace-in-note",
			"file-new-note",
			"file-new-type",
			"note-archive",
			"note-delete",
			"note-restore-deleted",
			"note-toggle-favorite",
			"note-toggle-organized",
			"vault-add-remote",
			"vault-commit-push",
			"vault-pull",
			"vault-repair",
			"vault-resolve-conflicts",
		]);
	});

	it("takes the command palette's changes away, too", () => {
		const changes = [
			"archive-note",
			"change-note-type",
			"create-note",
			"create-type",
			"delete-folder",
			"delete-note",
			"move-note-to-folder",
			"move-view-up-inbox",
			"new-project",
			"rename-folder",
			"save-note",
			"turn-current-block-into-heading-1",
			"undo-action",
		];

		expect(lostTo(READING, changes)).toEqual(changes);
	});

	it("leaves looking around, searching, the look of a note and the settings", () => {
		expect(
			lostTo(READING, [
				"copy-active-deep-link",
				"export-note-pdf",
				"find-in-note",
				"go-all",
				"list-project",
				"new-ai-chat",
				"open-settings",
				"search-notes",
				"set-note-width-wide",
				"show-collection-as-board",
				"toggle-raw-editor",
				"use-dark-mode",
				APP_COMMAND_IDS.fileSave,
			]),
		).toEqual([]);
	});

	it("leaves the changes within a note to people who may edit just that one", () => {
		expect(
			lostTo(ONE_NOTE, ["change-note-type", "delete-note", "undo-action"]),
		).toEqual(["delete-note"]);
	});
});
