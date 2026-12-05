import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import {
	ContextMenu,
	ContextMenuItem,
	ContextMenuSeparator,
} from "./ContextMenu";

const firstPartyMenuSources = [
	[
		readFileSync("src/components/folder-tree/FolderContextMenu.tsx", "utf8"),
		"../ContextMenu",
	],
	[
		readFileSync("src/components/sidebar/SidebarSections.tsx", "utf8"),
		"../ContextMenu",
	],
	[
		readFileSync("src/components/sidebar/SidebarViewActions.tsx", "utf8"),
		"../ContextMenu",
	],
	[
		readFileSync(
			"src/components/note-list/NoteListContextMenuView.tsx",
			"utf8",
		),
		"../ContextMenu",
	],
	[
		readFileSync(
			"src/components/note-list/NoteListChangesMenuView.tsx",
			"utf8",
		),
		"../ContextMenu",
	],
	[
		readFileSync("src/components/SheetContextMenu.tsx", "utf8"),
		"./ContextMenu",
	],
];

describe("first-party right-click menus", () => {
	it("lets the widest item determine the max-content menu width", () => {
		render(
			createElement(
				ContextMenu,
				{ portal: false },
				createElement(
					ContextMenuItem,
					{ onClick: () => {}, role: "menuitem" },
					"A short menu item",
				),
				createElement(ContextMenuSeparator),
			),
		);

		expect(screen.getByRole("menu")).toHaveStyle({ width: "max-content" });
		expect(screen.getByRole("menuitem")).not.toHaveClass("w-full");
		expect(screen.getByRole("separator")).not.toHaveClass("w-full");
	});

	it.each(firstPartyMenuSources)(
		"uses the shared context menu shell",
		(source, modulePath) => {
			expect(source).toContain(modulePath);
			expect(source).toMatch(/<ContextMenu\b/);
		},
	);
});
