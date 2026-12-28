import { describe, expect, it } from "vitest";
import type { SidebarFilter } from "../types";
import {
	createWorkspaceList,
	type WorkspaceListOptions,
} from "./appWorkspacePaneProps";

function listOf(filter: SidebarFilter, visible = true) {
	return createWorkspaceList({
		visible,
		sidebarVisible: true,
		notes: { selection: { kind: "filter", filter } },
		pulse: {},
		vaultConfig: {},
	} as unknown as WorkspaceListOptions);
}

describe("createWorkspaceList", () => {
	it("shows the notes, Git's history or the deleted notes", () => {
		expect(listOf("all")).toMatchObject({ kind: "notes" });
		expect(listOf("pulse")).toMatchObject({ kind: "pulse" });
		expect(listOf("deleted")).toEqual({ kind: "deleted" });
	});

	it("shows none of them while the list is hidden", () => {
		expect(listOf("deleted", false)).toBe(false);
	});
});
