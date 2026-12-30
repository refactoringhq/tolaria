import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	entriesCacheKey,
	keptVault,
	noteKeptVault,
	writeCache,
} from "../../../packages/collab-client/src/entriesCache";
import { APP_STORAGE_KEYS as KEYS } from "../../constants/appStorage";
import { FakeCacheStorage } from "../offline/fakeCacheStorage.testUtils";
import { stubIndexedDb } from "../offline/fakeIndexedDb.testUtils";
import { accountCacheName } from "../offline/offlineCachePolicy";
import {
	leaveHostedFront,
	openHostedFront,
	setAccountCookie,
} from "./account.testUtils";
import { resetOwnVaultForTests, settleOwnVault } from "./ownVault";
import {
	isPersonHere,
	keepsNothing,
	resetPagePersonForTests,
} from "./pagePerson";

const NORA = "u_nora";
const LIST = entriesCacheKey({ baseUrl: "", account: NORA });
const SHARED_LIST = entriesCacheKey({ baseUrl: "/vaults/v_9", account: NORA });
const EDIT = `${LIST}\u0001bread.md`;
const NOTES = accountCacheName("nora");

let databaseOf: ReturnType<typeof stubIndexedDb>;
let caches: FakeCacheStorage;

const lists = () => databaseOf("tolaria-entries");
const outbox = () => databaseOf("tolaria-offline-edits");

/** Nora's browser loads the app at `path`. */
function openPageAt(path: string): void {
	openHostedFront(path);
	setAccountCookie(NORA);
	resetPagePersonForTests();
	resetOwnVaultForTests();
}

/** What this browser still has of her own vault. */
function left(): string[] {
	const things = {
		list: lists().has(LIST),
		edit: outbox().has(EDIT),
		note: caches.stores.has(NOTES),
		setting: localStorage.getItem(KEYS.lastActiveNotePath) !== null,
	};
	const there = Object.entries(things).filter(([, kept]) => kept);
	return there.map(([name]) => name);
}

const EVERYTHING = ["list", "edit", "note", "setting"];

beforeEach(async () => {
	databaseOf = stubIndexedDb();
	caches = new FakeCacheStorage();
	vi.stubGlobal("caches", caches);
	openPageAt("/");
	await writeCache("head", [], LIST);
	await writeCache("head", [], SHARED_LIST);
	outbox().set(EDIT, {});
	await caches.open(NOTES);
	localStorage.setItem(KEYS.lastActiveNotePath, "bread.md");
	localStorage.setItem(KEYS.theme, "dark");
	expect(left()).toEqual(EVERYTHING);
});

afterEach(() => {
	leaveHostedFront();
	resetPagePersonForTests();
	resetOwnVaultForTests();
	vi.restoreAllMocks();
	vi.useRealTimers();
});

describe("what is kept of the person's own vault", () => {
	it.each([
		["nothing is known of it yet", null, null],
		["the app remembers it, from before anything was noted", "v_1", null],
		["it is noted", null, "v_1"],
		["it is noted and remembered", "v_1", "v_1"],
	])("stays while it is that vault's: %s", async (_, before, noted) => {
		if (noted) await noteKeptVault(NORA, noted);
		expect(await settleOwnVault("v_1", before)).toBe(false);
		expect(left()).toEqual(EVERYTHING);
		expect(await keptVault(NORA)).toBe("v_1");
		expect(isPersonHere()).toBe(true);
	});

	it.each([
		["another vault, and the old one is noted", "v_2", null, "v_1"],
		[
			"another vault, and only the app remembers the old one",
			"v_2",
			"v_1",
			null,
		],
		["another vault, and both know the old one", "v_2", "v_1", "v_1"],
		["another vault, and letting go failed before", "v_2", "v_2", "v_1"],
		["no vault, and the old one is noted", null, null, "v_1"],
		["no vault, and only the app remembers the old one", null, "v_1", null],
	])(
		"goes with the page when the person has %s",
		async (_, now, before, noted) => {
			if (noted) await noteKeptVault(NORA, noted);
			expect(await settleOwnVault(now, before)).toBe(true);
			expect(left()).toEqual([]);
			expect(await keptVault(NORA)).toBe(now);
			expect(isPersonHere()).toBe(false);
			expect(keepsNothing()).toBe(true);
		},
	);

	it("goes without what was kept of shared vaults, and how the app looks here", async () => {
		await settleOwnVault("v_2", "v_1");
		expect(lists().has(SHARED_LIST)).toBe(true);
		expect(localStorage.getItem(KEYS.theme)).toBe("dark");
	});

	it("goes behind a page that shows something else", async () => {
		openPageAt("/shared");
		expect(await settleOwnVault("v_2", "v_1")).toBe(false);
		expect(left()).toEqual([]);
		expect(await keptVault(NORA)).toBe("v_2");
		expect(isPersonHere()).toBe(true);
	});

	it("goes when the vault is replaced under an open page", async () => {
		await settleOwnVault("v_1", null);
		expect(await settleOwnVault("v_1", "v_1")).toBe(false);
		expect(left()).toEqual(EVERYTHING);
		expect(await settleOwnVault("v_2", "v_1")).toBe(true);
		expect(left()).toEqual([]);
	});

	it("is the new vault's once another tab has cleared the old one away", async () => {
		await noteKeptVault(NORA, "v_2");
		expect(await settleOwnVault("v_2", "v_1")).toBe(true);
		expect(left()).toEqual(EVERYTHING);
	});

	it("goes, too, where only this page still knew the old vault", async () => {
		await settleOwnVault("v_1", null);
		// The front's own page deleted the vault, and the service worker what was kept of it.
		lists().clear();
		outbox().clear();
		outbox().set(EDIT, { content: "kept by this page since then" });
		expect(await settleOwnVault("v_2", "v_1")).toBe(true);
		expect(left()).toEqual([]);
	});

	it("stays when a first vault was made in another tab", async () => {
		lists().clear();
		openPageAt("/shared");
		await settleOwnVault(null, null);
		// The other tab lists it already and just hasn't noted its name.
		await writeCache("head", [], LIST);
		expect(await settleOwnVault("v_1", null)).toBe(false);
		expect(left()).toEqual(EVERYTHING);
		expect(await keptVault(NORA)).toBe("v_1");
	});

	it("is nobody's business where the page has no account", async () => {
		openPageAt("/links/tok_1.sig/");
		expect(await settleOwnVault(null, "v_1")).toBe(false);
		expect(left()).toEqual(EVERYTHING);
	});
});

describe("a browser that can't let go of the old vault", () => {
	const FIRST_KNOWN = [
		["it is noted", "v_1"],
		["only the app remembers it", null],
	] as const;

	beforeEach(() => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
	});

	/** Opening the unsent changes ends as `answer` does. Answers how to repair that. */
	function breakOutbox(answer: () => object): () => void {
		const working = indexedDB;
		const open = (name: string, version?: number) =>
			name === "tolaria-offline-edits" ? answer() : working.open(name, version);
		vi.stubGlobal("indexedDB", { open });
		return () => vi.stubGlobal("indexedDB", working);
	}

	const blocked = () => {
		throw new Error("blocked");
	};

	/** The list's storage keeps what it has, without a word. */
	function blockLists(): () => void {
		const refusing = { delete: () => false };
		const records = Object.assign(lists(), refusing);
		return () => {
			for (const name of Object.keys(refusing))
				Reflect.deleteProperty(records, name);
		};
	}

	async function expectToStayThenGo(unblock: () => void): Promise<void> {
		expect(isPersonHere()).toBe(true);
		expect(keepsNothing()).toBe(false);
		expect(await keptVault(NORA)).toBe("v_1");

		unblock();
		expect(await settleOwnVault("v_2", "v_2")).toBe(true);
		expect(left()).toEqual([]);
		expect(await keptVault(NORA)).toBe("v_2");
	}

	it.each(FIRST_KNOWN)(
		"stays on the page while its unsent changes can't be deleted, and tries again: %s",
		async (_, noted) => {
			if (noted) await noteKeptVault(NORA, noted);
			const unblock = breakOutbox(blocked);
			expect(await settleOwnVault("v_2", "v_1")).toBe(false);
			expect(console.warn).toHaveBeenCalledOnce();
			await expectToStayThenGo(unblock);
		},
	);

	it("stays on the page while its list can't be deleted, and tries again", async () => {
		await noteKeptVault(NORA, "v_1");
		const unblock = blockLists();
		expect(await settleOwnVault("v_2", "v_1")).toBe(false);
		await expectToStayThenGo(unblock);
	});

	it("still knows the old one after the page has loaded again", async () => {
		const unblock = breakOutbox(blocked);
		await settleOwnVault("v_2", "v_1");
		unblock();
		openPageAt("/");
		expect(await settleOwnVault("v_2", "v_2")).toBe(true);
		expect(left()).toEqual([]);
	});

	it("leaves a page that has it in its memory only", async () => {
		vi.stubGlobal("indexedDB", { open: blocked });
		expect(await settleOwnVault("v_2", "v_1")).toBe(true);
	});

	it("isn't loaded over and over while its unsent changes never go", async () => {
		vi.useFakeTimers();
		await noteKeptVault(NORA, "v_1");
		breakOutbox(() => ({}));
		const other = settleOwnVault("v_2", "v_1");
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await other).toBe(false);
		expect(isPersonHere()).toBe(true);
		expect(await keptVault(NORA)).toBe("v_1");
	});

	it("leaves once what took too long has worked after all", async () => {
		vi.useFakeTimers();
		await noteKeptVault(NORA, "v_1");
		const unblock = breakOutbox(() => ({}));
		const late = settleOwnVault("v_2", "v_1");
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await late).toBe(false);

		unblock();
		await noteKeptVault(NORA, "v_2");
		expect(await settleOwnVault("v_2", "v_2")).toBe(true);
	});

	it("doesn't hold the page up when its storage never answers", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("indexedDB", { open: () => ({}) });
		const other = settleOwnVault("v_2", "v_1");
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await other).toBe(true);
		expect(localStorage.getItem(KEYS.lastActiveNotePath)).toBeNull();

		// Loaded again, it knows of no other vault, so it isn't left a second time.
		openPageAt("/");
		const again = settleOwnVault("v_2", "v_2");
		await vi.advanceTimersByTimeAsync(10_000);
		expect(await again).toBe(false);
		expect(isPersonHere()).toBe(true);
		// From now on it doesn't even wait.
		expect(await settleOwnVault("v_2", "v_2")).toBe(false);
	});
});
