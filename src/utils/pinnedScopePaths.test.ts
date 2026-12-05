import { describe, expect, it } from "vitest";
import type { ModifiedFile, PulseCommit, VaultEntry } from "../types";
import { scopeFoldersToEntries } from "./scopedFolders";
import { filterModifiedFilesToEntries } from "./scopedModifiedFiles";
import { scopePulseCommits } from "./scopedPulseCommits";

const VAULT = "C:\\Users\\luca\\Vault";

function markdownEntry(path: string): VaultEntry {
	return { path, fileKind: "markdown" } as VaultEntry;
}

function modifiedFile(relativePath: string): ModifiedFile {
	const path = `${VAULT}\\${relativePath.replaceAll("/", "\\")}`;
	return { path, relativePath, vaultPath: VAULT, status: "modified" };
}

function pulseCommit(): PulseCommit {
	return {
		hash: "abc",
		shortHash: "abc",
		message: "edit",
		date: 0,
		githubUrl: null,
		files: [
			{ path: "work/note-a.md", status: "modified", title: "note-a" },
			{ path: "work/note-b.md", status: "modified", title: "note-b" },
		],
		added: 0,
		modified: 2,
		deleted: 0,
	} as PulseCommit;
}

function scopeResults(entryPath: string) {
	const entries = [markdownEntry(entryPath)];
	const folders = scopeFoldersToEntries(
		[{ name: "work", path: "work", rootPath: VAULT, children: [] }],
		entries,
	);
	const changes = filterModifiedFilesToEntries(
		[modifiedFile("work/note-a.md"), modifiedFile("work/note-b.md")],
		entries,
		VAULT,
	);
	const pulse = scopePulseCommits([pulseCommit()], [entryPath], VAULT);
	return {
		folderNoteCount: folders[0]?.noteCount ?? 0,
		changedPaths: changes.map((file) => file.path),
		pulsePaths: pulse.flatMap((commit) => commit.files.map((file) => file.path)),
	};
}

const expected = {
	folderNoteCount: 1,
	changedPaths: [`${VAULT}\\work\\note-a.md`],
	pulsePaths: ["work/note-a.md"],
};

describe("pinned view scope paths", () => {
	it("scopes a Windows backslash path the same in folders, Changes and Pulse", () => {
		expect(scopeResults(`${VAULT}\\work\\note-a.md`)).toEqual(expected);
	});

	it("scopes a Windows path with a different drive-letter case the same in folders, Changes and Pulse", () => {
		expect(scopeResults("c:\\Users\\luca\\Vault\\work\\note-a.md")).toEqual(expected);
	});

	it("scopes a Windows extended-length path the same in folders, Changes and Pulse", () => {
		expect(scopeResults("\\\\?\\C:\\Users\\luca\\Vault\\work\\note-a.md")).toEqual(expected);
	});
});
