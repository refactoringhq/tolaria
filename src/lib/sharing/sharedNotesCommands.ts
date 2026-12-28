import type { SharedNotesReader } from "./sharedNotesReader";

/**
 * The commands of the palette and the keyboard that are left for someone who reads single notes of
 * someone else's vault (TOL-637). The vault itself isn't theirs to look through or to change, and
 * its server refuses both. A new command is theirs only once it is named here.
 */
const FOR_THE_NOTE = new Set([
	"copy-active-deep-link",
	"edit-find-in-note",
	"edit-paste-plain-text",
	"edit-redo",
	"edit-replace-in-note",
	"edit-undo",
	"export-note-pdf",
	"file-save",
	"find-in-note",
	"open-docs",
	"paste-plain-text",
	"redo-action",
	"replace-in-note",
	"save-note",
	"toggle-table-of-contents",
	"undo-action",
	"use-dark-mode",
	"use-light-mode",
	"use-system-language",
	"use-system-theme-mode",
	"view-command-palette",
	"view-toggle-table-of-contents",
	"view-zoom-in",
	"view-zoom-out",
	"view-zoom-reset",
	"zoom-in",
	"zoom-out",
	"zoom-reset",
]);

/** Whoever has an account can also have several shared notes, and settings of their own. */
const FOR_SEVERAL_NOTES = new Set([
	"app-settings",
	"edit-find-in-vault",
	"file-quick-open",
	"go-back",
	"go-forward",
	"open-language-settings",
	"open-settings",
	"search-notes",
	"view-go-back",
	"view-go-forward",
]);

const FAMILIES = ["set-note-width-", "switch-language-"];

export function isCommandFor(
	reader: SharedNotesReader | null,
	id: string,
): boolean {
	if (reader === null || FOR_THE_NOTE.has(id)) return true;
	if (reader === "guest" && FOR_SEVERAL_NOTES.has(id)) return true;
	return FAMILIES.some((family) => id.startsWith(family));
}
