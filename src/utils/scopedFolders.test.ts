import { describe, expect, it } from "vitest";
import { MOCK_ENTRIES } from "../mock-tauri/mock-entries";
import { scopeFoldersToEntries } from "./scopedFolders";

describe("scopeFoldersToEntries", () => {
	it("counts nested folders relative to their owning vault root", () => {
		const entries = [
			{ path: "/vault/parent/child/match.md", fileKind: "markdown" },
			{ path: "/vault/other/parent/child/leak.md", fileKind: "markdown" },
		].map((entry) => ({
			...MOCK_ENTRIES[0],
			...entry,
		}));
		const folders = scopeFoldersToEntries(
			[
				{
					name: "parent",
					path: "parent",
					rootPath: "/vault",
					children: [
						{
							name: "child",
							path: "parent/child",
							rootPath: "/vault",
							children: [],
						},
					],
				},
			],
			entries,
		);

		expect(folders).toEqual([
			expect.objectContaining({
				name: "parent",
				noteCount: 1,
				children: [expect.objectContaining({ name: "child", noteCount: 1 })],
			}),
		]);
	});

	it("does not guess the root for absolute entries when a folder has no root", () => {
		const project = MOCK_ENTRIES.find((entry) => entry.isA === "Project");
		if (!project) throw new Error("Expected a project fixture");

		expect(
			scopeFoldersToEntries(
				[{ name: "Work", path: "Work", children: [] }],
				[project],
			),
		).toEqual([]);
	});
});
