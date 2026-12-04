import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const firstPartyMenuFiles = [
	["./folder-tree/FolderContextMenu.tsx", "../ContextMenu"],
	["./sidebar/SidebarSections.tsx", "../ContextMenu"],
	["./sidebar/SidebarViewActions.tsx", "../ContextMenu"],
	["./note-list/NoteListContextMenuView.tsx", "../ContextMenu"],
	["./note-list/NoteListChangesMenuView.tsx", "../ContextMenu"],
	["./SheetContextMenu.tsx", "./ContextMenu"],
];

describe("first-party right-click menus", () => {
	it.each(firstPartyMenuFiles)(
		"%s uses the shared context menu shell",
		(file, modulePath) => {
			const source = readFileSync(new URL(file, import.meta.url), "utf8");

			expect(source).toContain(modulePath);
			expect(source).toMatch(/<ContextMenu\b/);
		},
	);
});
