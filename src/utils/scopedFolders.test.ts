import { describe, expect, it } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import { scopeFoldersToEntries } from "./scopedFolders";

describe("scopeFoldersToEntries", () => {
	it("hides empty folders and counts matching notes in visible folders", () => {
		const project = MOCK_ENTRIES.find((entry) => entry.isA === "Project");
		if (!project) throw new Error("Expected a project fixture");
		const projectFolder = project.path.split("/").slice(-2, -1)[0];
		if (!projectFolder) throw new Error("Expected the project to be in a folder");
		const folders = scopeFoldersToEntries(
			[
				{ name: "Work", path: projectFolder, children: [] },
				{ name: "Personal", path: "responsibility", children: [] },
			],
			[project],
		);

		expect(folders).toEqual([
			expect.objectContaining({ name: "Work", noteCount: 1 }),
		]);
	});
});
