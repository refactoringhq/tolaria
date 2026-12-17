import { expect, it, vi } from "vitest";

const recovery = vi.hoisted(() => vi.fn(() => false));

vi.mock("./workspaceTextRecovery", () => ({
	nativeWorkspaceTextBatchWriter: () => undefined,
	recoverNativeWorkspaceText: recovery,
	writeNativeWorkspaceText: () => null,
}));

vi.mock("./fileSystemWorkspaceRepository", () => ({
	normalizedWorkspaceRelativePath: (path: string) => path,
}));

vi.mock("./localVaultSnapshot", () => ({
	mobileFileKindForPath: () => "text",
}));

vi.mock("./mobileVaultConfig", () => ({
	parseMobileVaultConfig: () => null,
	serializeMobileVaultConfig: () => "",
}));

import { parseLocalVaultDocument } from "./localVaultFrontmatter";
import {
	localVaultFile,
	readWorkspaceFileIndex,
	readWorkspaceTextFileAsync,
} from "./expoWorkspaceFileSystem";

it("treats text files with invalid UTF-8 as binary instead of failing the vault read", () => {
	const bytes = new Uint8Array([0x50, 0x72, 0x61, 0x67, 0x75, 0x65, 0xe1]);
	const file = {
		bytesSync: () => bytes,
		info: () => ({ creationTime: 1, modificationTime: 2, size: bytes.length }),
		textSync: () => {
			throw new TypeError("Invalid UTF-8");
		},
		uri: "file:///vault/legacy.txt",
	} as never;

	expect(localVaultFile(file, "legacy.txt")).toMatchObject({
		content: "",
		fileKind: "binary",
		relativePath: "legacy.txt",
		size: bytes.length,
	});
});

it("treats invalid UTF-8 that Android decoded to U+FFFD as binary", () => {
	const bytes = new Uint8Array([0x50, 0x72, 0x61, 0x67, 0x75, 0x65, 0xe1]);
	const file = {
		bytesSync: () => bytes,
		info: () => ({ creationTime: 1, modificationTime: 2, size: bytes.length }),
		textSync: () => "Prague\uFFFD",
		uri: "file:///vault/legacy.txt",
	} as never;

	expect(localVaultFile(file, "legacy.txt")).toMatchObject({ content: "", fileKind: "binary" });
});

it("keeps a real U+FFFD in valid UTF-8 text", () => {
	const file = {
		bytesSync: () => new TextEncoder().encode("a\uFFFDb"),
		info: () => ({ creationTime: 1, modificationTime: 2, size: 5 }),
		textSync: () => "a\uFFFDb",
		uri: "file:///vault/replacement.md",
	} as never;

	expect(localVaultFile(file, "replacement.md")).toMatchObject({ content: "a\uFFFDb", fileKind: "text" });
});

it("drops a leading BOM that the native decoder keeps so frontmatter still parses", () => {
	const text = "\uFEFF---\ntitle: Bom note\n---\nBody";
	const file = {
		bytesSync: vi.fn(() => new TextEncoder().encode(text)),
		info: () => ({ creationTime: 1, modificationTime: 2, size: 20 }),
		textSync: () => text,
		uri: "file:///vault/bom.md",
	};

	const { content } = localVaultFile(file as never, "bom.md");

	expect(content).toBe("---\ntitle: Bom note\n---\nBody");
	expect(parseLocalVaultDocument(content).frontmatter).toEqual({ title: "Bom note" });
	expect(parseLocalVaultDocument(text).frontmatter).toEqual({});
});

it("preserves valid UTF-8 text and still propagates filesystem read failures", () => {
	const file = {
		bytesSync: vi.fn(() => new TextEncoder().encode("Praha áéí")),
		info: () => ({ creationTime: 1, modificationTime: 2, size: 12 }),
		textSync: () => "Praha áéí",
		uri: "file:///vault/valid.txt",
	};
	const unreadable = {
		...file,
		bytesSync: () => {
			throw new Error("provider download unavailable");
		},
		textSync: () => {
			throw new Error("provider download unavailable");
		},
	};

	expect(localVaultFile(file as never, "valid.txt")).toMatchObject({
		content: "Praha áéí",
		fileKind: "text",
	});
	expect(file.bytesSync).not.toHaveBeenCalled();
	expect(() => localVaultFile(unreadable as never, "valid.txt")).toThrow(
		"provider download unavailable",
	);
});

it("reads note bytes without synchronously replaying native recovery", async () => {
	const file = { exists: true, text: vi.fn(async () => "# Disk content") };
	const module = {
		File: class {
			exists: boolean;
			text = file.text;

			constructor(_root: string, ...path: string[]) {
				this.exists = path.at(-1) !== "tolaria-checkout.json";
			}
		},
	} as never;

	await expect(
		readWorkspaceTextFileAsync(module, "file:///vault", "note.md"),
	).resolves.toBe("# Disk content");
	expect(recovery).not.toHaveBeenCalled();
	expect(file.text).toHaveBeenCalledOnce();
});

function createFakeVaultFileSystem(
	files: Map<string, string>,
	children: Map<string, object[]>,
) {
	class FakeDirectory {
		name: string;
		uri: string;
		exists = true;

		constructor(root: string, ...segments: string[]) {
			this.uri = [root, ...segments].join("/");
			this.name = segments.at(-1) ?? root.split("/").at(-1) ?? "";
		}

		list(): object[] {
			return children.get(this.uri) ?? [];
		}
	}
	class FakeFile {
		name: string;
		uri: string;
		exists: boolean;

		constructor(root: string, ...segments: string[]) {
			this.uri = [root, ...segments].join("/");
			this.name = segments.at(-1) ?? root.split("/").at(-1) ?? "";
			this.exists = files.has(this.uri);
		}

		info() {
			return {
				creationTime: 1,
				modificationTime: 2,
				size: this.bytesSync().length,
			};
		}

		bytesSync() {
			return new TextEncoder().encode(files.get(this.uri) ?? "");
		}

		textSync() {
			return files.get(this.uri) ?? "";
		}
	}
	return {
		Directory: FakeDirectory,
		File: FakeFile,
		Paths: { document: "file:///" },
	};
}

it("indexes ordinary Markdown files in nested folders and skips hidden Git data", () => {
	const files = new Map<string, string>([
		[
			"file:///vault/Projects/Field Notes.md",
			"---\ntype: Note\n---\n# Field notes",
		],
		["file:///vault/Projects/Launch/Checklist.md", "# Checklist"],
		["file:///vault/.git/config", "[core]"],
	]);
	const children = new Map<string, object[]>();
	const fakeFileSystem = createFakeVaultFileSystem(files, children);
	const project = new fakeFileSystem.Directory("file:///vault", "Projects");
	const launch = new fakeFileSystem.Directory(
		"file:///vault",
		"Projects",
		"Launch",
	);
	children.set("file:///vault", [project]);
	children.set("file:///vault/Projects", [
		new fakeFileSystem.File("file:///vault/Projects/Field Notes.md"),
		launch,
	]);
	children.set("file:///vault/Projects/Launch", [
		new fakeFileSystem.File("file:///vault/Projects/Launch/Checklist.md"),
	]);
	children.set("file:///vault/.git", [
		new fakeFileSystem.File("file:///vault/.git/config"),
	]);

	const index = readWorkspaceFileIndex(
		fakeFileSystem as never,
		"file:///vault",
	);

	expect(index.directories).toEqual(["Projects", "Projects/Launch"]);
	expect(
		index.files.map(({ relativePath, content }) => [relativePath, content]),
	).toEqual([
		["Projects/Field Notes.md", "---\ntype: Note\n---\n# Field notes"],
		["Projects/Launch/Checklist.md", "# Checklist"],
	]);
});
