import * as expo from "expo-file-system";
import { beforeEach, expect, it, vi } from "vitest";
import { vaultConfigFile } from "../expoWorkspaceFileSystem";
import { readManagedCatalogFile } from "./managedCatalogFile.native";

const fixture = vi.hoisted(() => {
	const files = new Map<string, string>();
	const reads = new Set<string>();
	const save = vi.fn(
		async (_root: string, changes: { path: string; content: string }[]) => {
			for (const { path, content } of changes) files.set(path, content);
		},
	);
	return {
		files,
		reads,
		save,
		recovery: vi.fn(() => false),
		unsafe: "",
		batch: true,
	};
});
const documents =
	"file:///var/mobile/Containers/Data/Application/11111111-2222-3333-4444-555555555555/Documents/";
vi.mock("expo-file-system", () => ({
	Paths: {
		get document() {
			return { uri: documents };
		},
	},
	Directory: class {
		uri = `${documents}.tolaria-mobile-config/`;
	},
	File: class {
		constructor(
			_root: object,
			readonly folder: string,
			readonly name: string = folder,
		) {}
		get parentDirectory() {
			return { uri: `${documents}${this.folder}/`, create: vi.fn() };
		}
		get uri() {
			return this.parentDirectory.uri + this.name;
		}
		get exists() {
			return fixture.files.has(this.name);
		}
		textSync() {
			fixture.reads.add(this.name);
			return fixture.files.get(this.name);
		}
		async text() {
			return this.textSync();
		}
	},
}));
vi.mock("../nativeWorkspaceAccess", () => ({
	optionalNativeWorkspaceAccessModule: () => ({
		gitEntryInfo: (uri: string) => {
			const name = uri.slice(uri.lastIndexOf("/") + 1);
			if (name === fixture.unsafe) throw new Error("link");
			const value = fixture.files.get(name);
			return {
				exists: value !== undefined,
				isDirectory: false,
				size: Buffer.byteLength(value ?? ""),
			};
		},
		createWorkspaceOperationId: () => "test-operation",
		recoverWorkspaceText: fixture.recovery,
		saveWorkspaceTexts: fixture.batch ? fixture.save : undefined,
		saveWorkspaceText: async (_root: string, name: string, content: string) => {
			fixture.files.set(name, content);
		},
	}),
}));

const index = "list-settings-index-v1.json";
const desk = "Documents/Local Vaults/desk439";
const travel = "Documents/Git Vaults/travel439";
const catalog = {
	vaults: [
		{
			id: "travel439",
			label: "Travel",
			repositoryUrl: "https://github.com/example/travel.git",
		},
	],
	activeId: "travel439",
	localVaults: [
		{ id: "desk439", label: "Desk", directory: "Local Vaults/desk439" },
	],
	activeLocalId: null,
};
// Swift output captured after moving the two disposable vaults and editing Travel.
const old = {
	[travel]: { filename: "vault-l8dp6y.json", prefix: 3407050461 },
	[desk]: { filename: "vault-n1fqu8.json", prefix: 3407050461 },
};
const current = {
	[travel]: { filename: "vault-13v8tqc.json", prefix: 3264375947 },
	[desk]: { filename: "vault-3zunwu.json", prefix: 3264375947 },
};
const local =
	'{"defaultNoteWidth":"wide","inbox":{"noteListProperties":["topic","stage"]},"future":{"exact":12345678901234567890123,"emoji":"🪴"}}';
const git =
	'{"defaultNoteWidth":"normal","inbox":{"noteListProperties":["location"]}}';
const { files, save } = fixture;
beforeEach(() => {
	files.clear();
	fixture.reads.clear();
	fixture.unsafe = "";
	fixture.batch = true;
	save.mockClear();
	fixture.recovery.mockClear();
	files.set("git-vaults.json", JSON.stringify(catalog));
	files.set(index, JSON.stringify(old));
	files.set(old[desk].filename, local);
	files.set(old[travel].filename, git);
});

it("opens both vaults after a return from Swift and keeps later edits on another read", async () => {
	expect(await readManagedCatalogFile()).toEqual(catalog);
	expect(files.get(current[desk].filename)).toBe(local);
	expect(files.get(current[travel].filename)).toBe(git);
	expect(files.get(index)).toBe(JSON.stringify(current));
	expect(save).toHaveBeenCalledTimes(1);
	expect(save.mock.calls[0]?.[1]).toHaveLength(3);
	expect(fixture.recovery).toHaveBeenCalledWith(
		`${documents}.tolaria-mobile-config/`,
	);
	files.set(current[desk].filename, "{}");
	await readManagedCatalogFile();
	expect(files.get(current[desk].filename)).toBe("{}");
	expect(files.get(old[desk].filename)).toBe(local);
	expect(files.get(old[travel].filename)).toBe(git);
	expect(save).toHaveBeenCalledTimes(1);
});

it("resumes a byte-identical copy after interruption and accepts a prior URL without a slash", async () => {
	files.set(current[desk].filename, local);
	files.set(
		index,
		JSON.stringify({
			...old,
			[travel]: { filename: "vault-1ompjs1.json", prefix: 3407050461 },
		}),
	);
	files.delete(old[travel].filename);
	files.set("vault-1ompjs1.json", git);
	await readManagedCatalogFile();
	expect(files.get(index)).toBe(JSON.stringify(current));
	expect(save.mock.calls[0]?.[1].map((c) => c.path)).toEqual([
		current[travel].filename,
		index,
	]);
});

it("leaves a conflicting destination and its association untouched", async () => {
	files.set(current[desk].filename, "{}");
	await readManagedCatalogFile();
	expect(files.get(current[desk].filename)).toBe("{}");
	expect(files.get(index)).toBe(
		JSON.stringify({ ...old, [travel]: current[travel] }),
	);
	expect(files.get(current[travel].filename)).toBe(git);
});

it("keeps a removed vault's binding but never copies its preferences", async () => {
	files.set("git-vaults.json", JSON.stringify({ ...catalog, localVaults: [] }));
	await readManagedCatalogFile();
	expect(files.has(current[desk].filename)).toBe(false);
	expect(files.get(index)).toBe(
		JSON.stringify({ ...old, [travel]: current[travel] }),
	);
});

it("restores the selected vault while an inactive source is damaged and retries the repaired file", async () => {
	files.set(old[desk].filename, "{");
	await readManagedCatalogFile();
	expect(files.get(current[travel].filename)).toBe(git);
	expect(files.has(current[desk].filename)).toBe(false);
	files.set(old[desk].filename, local);
	await readManagedCatalogFile();
	expect(files.get(index)).toBe(JSON.stringify(current));
});

it("uses the registered filename in place for a directory URL without a final slash", async () => {
	const bare = { filename: "vault-b1giwz.json", prefix: 3264375947 };
	files.set(index, JSON.stringify({ ...old, [travel]: bare }));
	files.set(bare.filename, git);
	await readManagedCatalogFile();
	const root = `${documents}Git%20Vaults/travel439/`;
	expect(vaultConfigFile(expo, root, "write")?.name).toBe(bare.filename);
	expect(files.has(current[travel].filename)).toBe(false);
});

it.each([
	JSON.stringify({ [desk]: old[desk], [travel]: old[travel] }),
	"{",
	"[]",
	JSON.stringify({ ...old, [travel]: old[desk] }),
	JSON.stringify(old).replace("vault-l8dp6y.json", "../secret"),
	JSON.stringify(old).replace("3407050461", "-1"),
])("rejects malformed or mismatched bindings", async (bad) => {
	files.set(index, bad);
	await readManagedCatalogFile();
	expect(save).not.toHaveBeenCalled();
	expect(files.get(index)).toBe(bad);
	expect(fixture.reads.has("../secret")).toBe(false);
});

it("does not read unsafe or oversized paths, and never falls back to separate writes", async () => {
	fixture.unsafe = old[travel].filename;
	await readManagedCatalogFile();
	expect(fixture.reads.has(fixture.unsafe)).toBe(false);
	fixture.unsafe = "";
	files.set(old[travel].filename, " ".repeat(1_048_577));
	await readManagedCatalogFile();
	expect(fixture.reads.has(old[travel].filename)).toBe(false);
	files.set(old[travel].filename, git);
	fixture.batch = false;
	save.mockClear();
	await readManagedCatalogFile();
	expect(save).not.toHaveBeenCalled();
	expect(files.has(current[travel].filename)).toBe(false);
});

it("retries a failed publication on the next read without losing the selected vault", async () => {
	save.mockRejectedValueOnce(new Error("disk full"));
	expect(await readManagedCatalogFile()).toEqual(catalog);
	expect(files.get(index)).toBe(JSON.stringify(old));
	await readManagedCatalogFile();
	expect(files.get(index)).toBe(JSON.stringify(current));
});
const travelRoot = `${documents}Git%20Vaults/travel439/`;
it("reads the registered settings but refuses edits between a failed copy and a retry", async () => {
	save.mockRejectedValueOnce(new Error("disk full"));
	await readManagedCatalogFile();
	expect(vaultConfigFile(expo, travelRoot, "write")).toBeNull();
	expect(vaultConfigFile(expo, travelRoot, "read")?.textSync()).toBe(git);
	await readManagedCatalogFile();
	expect(vaultConfigFile(expo, travelRoot, "write")?.name).toBe(
		current[travel].filename,
	);
	expect(files.get(old[travel].filename)).toBe(git);
});

it.each([undefined, "{"])(
	"refuses to create editable defaults for missing or damaged current settings",
	async (damaged) => {
		await readManagedCatalogFile();
		if (damaged === undefined) files.delete(current[travel].filename);
		else files.set(current[travel].filename, damaged);
		expect(vaultConfigFile(expo, travelRoot, "write")).toBeNull();
		expect(vaultConfigFile(expo, travelRoot, "read")).toBeNull();
	},
);

it("blocks writing defaults under a malformed index but allows an ordinary installation without one", () => {
	files.set(index, "{");
	expect(vaultConfigFile(expo, travelRoot, "write")).toBeNull();
	files.delete(index);
	expect(vaultConfigFile(expo, travelRoot, "write")?.name).toBe(
		current[travel].filename,
	);
});
