import { describe, expect, it } from "vitest";
import type { ModifiedFile, VaultEntry } from "../types";
import { countVisibleModifiedFiles, filterModifiedFilesToEntries } from "./scopedModifiedFiles";

function entry(path: string): VaultEntry {
	return { path } as VaultEntry;
}

function file(path: string, relativePath: string): ModifiedFile {
	return { path, relativePath, status: "modified" };
}

describe("filterModifiedFilesToEntries", () => {
	it("keeps only changes for scoped notes using absolute or relative paths", () => {
		const files = [
			file("/vault/work/note-a.md", "work/note-a.md"),
			file("personal/note-b.md", "personal/note-b.md"),
		];

		expect(filterModifiedFilesToEntries(files, [entry("/vault/work/note-a.md")], "/vault"))
			.toEqual([files[0]]);
		expect(countVisibleModifiedFiles({ files, entries: [entry("/vault/work/note-a.md")], fallbackVaultPath: "/vault", enabled: true, shouldScope: true })).toBe(1);
		expect(countVisibleModifiedFiles({ files, entries: [], fallbackVaultPath: "/vault", enabled: false, shouldScope: true })).toBe(0);
	});
});
