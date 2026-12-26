import { beforeEach, expect, it, vi } from "vitest";
import {
	readManagedCatalogFile,
	writeManagedCatalogFile,
} from "./managedCatalogFile.native";

const fixture = vi.hoisted(() => {
	const home =
		"file:///var/mobile/Containers/Data/Application/11111111-2222-3333-4444-555555555555/";
	return {
		documents: { uri: `${home}Documents/` },
		records: `${home}Documents/.tolaria-mobile-config/list-settings-homes-v1/`,
		files: new Map<string, string>(),
		info: vi.fn<
			(uri: string) => { exists: boolean; isDirectory: boolean; size: number }
		>(),
		readRecord: vi.fn(),
		save: vi.fn(async (_root: string, name: string, content: string) => {
			fixture.files.set(name, content);
		}),
		read: vi.fn(async () => {}),
		recover: vi.fn(() => false),
		available: true,
		failPublish: false,
	};
});

vi.mock("expo-file-system", () => ({
	Paths: { document: fixture.documents },
	File: class {
		constructor(
			_root: object,
			readonly folder: string,
			readonly name: string,
		) {}
		get uri() {
			return this.parentDirectory.uri + this.name;
		}
		get exists() {
			return fixture.files.has(this.name);
		}
		get parentDirectory() {
			return {
				uri: `${fixture.documents.uri}${this.folder}/`,
				create: vi.fn(),
			};
		}
		textSync() {
			if (this.folder.endsWith("list-settings-homes-v1")) fixture.readRecord();
			return fixture.files.get(this.name);
		}
		async text() {
			const content = this.textSync();
			await fixture.read();
			return content;
		}
		write(value: string) {
			fixture.files.set(this.name, value);
		}
		delete() {
			fixture.files.delete(this.name);
		}
		move(target: { name: string }) {
			if (fixture.failPublish && this.name.endsWith(".pending"))
				throw new Error("interrupted");
			fixture.files.set(target.name, this.textSync() ?? "");
			this.delete();
		}
	},
}));

vi.mock("../nativeWorkspaceAccess", () => ({
	optionalNativeWorkspaceAccessModule: () =>
		fixture.available
			? {
					gitEntryInfo: fixture.info,
					recoverWorkspaceText: fixture.recover,
					saveWorkspaceText: fixture.save,
					createWorkspaceOperationId: () => "test-operation",
				}
			: null,
}));

const managed = {
	vaults: [
		{
			id: "travel",
			label: "Secret plans",
			repositoryUrl: "https://github.com/x/y.git",
		},
	],
	activeId: null,
	localVaults: [
		{ id: "desk", label: "Private notes", directory: "Local Vaults/desk" },
	],
	activeLocalId: "desk",
};
const primary = "git-vaults.json";
const record = "3264375947.json";
const expected = {
	prefix: 3264375947,
	roots: [
		{ id: "travel", relative: "Documents/Git Vaults/travel" },
		{ id: "desk", relative: "Documents/Local Vaults/desk" },
	],
};

beforeEach(() => {
	fixture.files.clear();
	fixture.files.set(primary, JSON.stringify(managed));
	fixture.available = true;
	fixture.failPublish = false;
	fixture.info.mockReset();
	fixture.info.mockImplementation((uri) => {
		const value = fixture.files.get(uri.slice(uri.lastIndexOf("/") + 1));
		return {
			exists: value !== undefined,
			isDirectory: false,
			size: value?.length ?? 0,
		};
	});
	fixture.readRecord.mockClear();
	fixture.read.mockClear();
	fixture.save.mockClear();
	fixture.recover.mockClear();
});

it("remembers inactive Git and local settings locations without saving labels or the original container", async () => {
	expect(await readManagedCatalogFile()).toEqual(managed);
	expect(fixture.save).toHaveBeenCalledWith(
		fixture.records,
		record,
		JSON.stringify(expected),
		"test-operation",
	);
	expect(fixture.files.get(record)).toBe(JSON.stringify(expected));
	expect(fixture.files.get(primary)).toBe(JSON.stringify(managed));
	expect(fixture.recover).toHaveBeenCalledWith(fixture.records);
	await readManagedCatalogFile();
	expect(fixture.save).toHaveBeenCalledTimes(1);
});

it("leaves unsafe or oversized migration files untouched without reading their contents", async () => {
	fixture.files.set(record, "old settings");
	fixture.info.mockImplementationOnce(() => {
		throw new Error("symbolic link");
	});
	fixture.info.mockReturnValueOnce({
		exists: true,
		isDirectory: true,
		size: 0,
	});
	fixture.info.mockReturnValueOnce({
		exists: true,
		isDirectory: false,
		size: 1_048_577,
	});
	for (let count = 0; count < 3; count += 1) {
		expect(await readManagedCatalogFile()).toEqual(managed);
	}
	expect(fixture.info).toHaveBeenCalledWith(fixture.records + record);
	expect(fixture.readRecord).not.toHaveBeenCalled();
	expect(fixture.save).not.toHaveBeenCalled();
	expect(fixture.files.get(record)).toBe("old settings");
});

it("records a newly registered vault even when its first settings save is later", async () => {
	const legacy = {
		id: "local-legacy",
		label: "Previous",
		directory: "Tolaria Vault",
	};
	const next = { ...managed, localVaults: [...managed.localVaults, legacy] };
	await writeManagedCatalogFile(next);
	expect(fixture.files.get(record)).toBe(
		JSON.stringify({
			...expected,
			roots: [
				...expected.roots,
				{ id: legacy.id, relative: "Documents/Tolaria Vault" },
			],
		}),
	);
	expect(fixture.files.get(primary)).toBe(JSON.stringify(next));
});

it("an older read cannot erase an updated catalog's settings locations", async () => {
	let resume: () => void = () => {};
	const pause = new Promise<void>((resolve) => {
		resume = resolve;
	});
	fixture.read.mockImplementationOnce(() => pause);
	const earlier = readManagedCatalogFile();
	await vi.waitFor(() => expect(fixture.read).toHaveBeenCalled());
	const next = { ...managed, vaults: [] };
	const saving = writeManagedCatalogFile(next);
	// Let pending catalog I/O finish while the first read is still paused.
	await new Promise<void>((resolve) => setTimeout(resolve, 0));
	resume();
	expect(await earlier).toEqual(managed);
	await saving;
	expect(fixture.files.get(primary)).toBe(JSON.stringify(next));
	expect(fixture.files.get(record)).toBe(
		JSON.stringify({ ...expected, roots: expected.roots.slice(1) }),
	);
});

it("does not register an interrupted catalog replacement", async () => {
	fixture.failPublish = true;
	await expect(
		writeManagedCatalogFile({
			...managed,
			localVaults: [],
			activeLocalId: null,
		}),
	).rejects.toThrow("interrupted");
	expect(fixture.save).not.toHaveBeenCalled();
});

it("keeps a catalog usable when recording its old settings locations fails and retries on read", async () => {
	fixture.save.mockRejectedValueOnce(new Error("disk full"));
	await expect(writeManagedCatalogFile(managed)).resolves.toBeUndefined();
	expect(fixture.files.has(record)).toBe(false);
	expect(await readManagedCatalogFile()).toEqual(managed);
	expect(fixture.files.get(record)).toBe(JSON.stringify(expected));
});

it("leaves other platforms and missing catalogs untouched", async () => {
	fixture.available = false;
	await readManagedCatalogFile();
	fixture.available = true;
	fixture.files.clear();
	await readManagedCatalogFile();
	expect(fixture.save).not.toHaveBeenCalled();
	expect(fixture.files.size).toBe(0);
});
