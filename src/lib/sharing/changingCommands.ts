import type { ChangeRights } from "./vaultAccess";

/** Commands that write into the open note. */
const NOTE_CHANGES = new Set([
	"archive-note",
	"change-note-type",
	"edit-replace-in-note",
	"note-archive",
	"note-toggle-favorite",
	"note-toggle-organized",
	"paste-plain-text",
	"redo-action",
	"remove-note-icon",
	"replace-in-note",
	"save-note",
	"set-note-icon",
	"toggle-favorite",
	"toggle-organized",
	"undo-action",
]);

/** Commands that add, move or remove files, or change what everyone sees of the vault. */
const VAULT_CHANGES = new Set([
	"add-remote",
	"commit-push",
	"create-note",
	"create-note-current-folder",
	"create-sheet",
	"create-type",
	"customize-note-list-columns",
	"delete-folder",
	"delete-note",
	"file-new-note",
	"file-new-type",
	"generate-commit-message",
	"git-pull",
	"initialize-git",
	"move-note-to-folder",
	"note-delete",
	"note-restore-deleted",
	"rename-folder",
	"repair-vault",
	"resolve-conflicts",
	"restore-deleted-note",
	"restore-vault-ai-guidance",
	"vault-add-remote",
	"vault-commit-push",
	"vault-pull",
	"vault-repair",
	"vault-resolve-conflicts",
]);

function changesNote(id: string): boolean {
	return NOTE_CHANGES.has(id) || id.startsWith("turn-current-block-into-");
}

function changesVault(id: string): boolean {
	if (id === "new-ai-chat") return false;
	return (
		VAULT_CHANGES.has(id) ||
		id.startsWith("new-") ||
		id.startsWith("move-view-")
	);
}

/**
 * Whether the command `id` is there for somebody with these rights (TOL-640): what changes the
 * vault or the open note is left out where it can only be read. Saving, undo and redo by keyboard
 * stay, because they belong to whatever field has the focus.
 */
export function mayRunCommand(rights: ChangeRights, id: string): boolean {
	if (changesVault(id)) return rights.vault;
	return rights.note || !changesNote(id);
}
