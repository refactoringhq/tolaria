// File access for the Linux render latency gate (TOL-512). Every path the gate touches is
// built by the gate itself (repo files, its output folder, temporary vaults and the stored
// main builds); this module is the one place that reads or writes them.
import {
	accessSync,
	closeSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	opendirSync,
	openSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import path from "node:path";

interface Folder {
	dir: string;
}

interface FileRef {
	file: string;
}

interface FileContents extends FileRef {
	content: string | Uint8Array;
}

interface TempFolder {
	parent: string;
	prefix: string;
}

interface FileCopy {
	from: string;
	to: string;
}

interface PathRef {
	target: string;
}

export function ensureDir({ dir }: Folder): string {
	mkdirSync(dir, { recursive: true });
	return dir;
}

export function makeTempDir({ parent, prefix }: TempFolder): string {
	return mkdtempSync(path.join(ensureDir({ dir: parent }), prefix));
}

export function removeTree({ dir }: Folder): void {
	rmSync(dir, { force: true, recursive: true });
}

export function copyFile({ from, to }: FileCopy): void {
	copyFileSync(from, to);
}

// Creates the parent folder first: another step in the same worktree (a Playwright run, a
// cleanup) can remove test-results/ while the gate runs, and a lost screenshot folder must not
// throw away a finished measurement (TOL-574 push, 2026-12-15).
export function writeFile({ file, content }: FileContents): void {
	mkdirSync(path.dirname(file), { recursive: true });
	const fd = openSync(file, "w");
	try {
		writeFileSync(fd, content);
	} finally {
		closeSync(fd);
	}
}

export function readText({ file }: FileRef): string {
	return readBytes({ file }).toString("utf8");
}

export function readBytes({ file }: FileRef): Buffer {
	const fd = openSync(file, "r");
	try {
		return readFileSync(fd);
	} finally {
		closeSync(fd);
	}
}

// An append-only log file descriptor for a child process's stdout and stderr.
export function openLog({ file }: FileRef): number {
	return openSync(file, "a");
}

export function pathExists({ target }: PathRef): boolean {
	try {
		accessSync(target);
		return true;
	} catch {
		return false;
	}
}

export function listDir({ dir }: Folder): string[] {
	if (!pathExists({ target: dir })) return [];
	const directory = opendirSync(dir);
	try {
		const names: string[] = [];
		for (
			let entry = directory.readSync();
			entry;
			entry = directory.readSync()
		) {
			names.push(entry.name);
		}
		return names.sort();
	} finally {
		directory.closeSync();
	}
}
