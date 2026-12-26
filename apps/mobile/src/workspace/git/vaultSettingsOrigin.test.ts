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
