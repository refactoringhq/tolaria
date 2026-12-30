import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	entriesCacheKey,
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
import { openPage } from "./accountPages";
import { leaveNothingBehind } from "./leaveNothing";
import {
	isStillTheirs,
	onLoggedOut,
	pageAccount,
	resetPagePersonForTests,
} from "./pagePerson";

vi.mock("./accountPages", () => ({ openPage: vi.fn() }));

const NORA = "u_nora";
const LIST = entriesCacheKey({ baseUrl: "", account: NORA });
const EDIT = `${LIST}\u0001bread.md`;
const OMARS_EDIT = `${entriesCacheKey({ baseUrl: "", account: "u_omar" })}\u0001tea.md`;

let databaseOf: ReturnType<typeof stubIndexedDb>;
let caches: FakeCacheStorage;

const lists = () => databaseOf("tolaria-entries");
const outbox = () => databaseOf("tolaria-offline-edits");

/** What of Nora's this browser still has. */
async function left(): Promise<string[]> {
	const things = {
		list: lists().has(LIST),
		edit: outbox().has(EDIT),
		note: (await caches.keys()).length > 0,
		setting: localStorage.getItem(KEYS.lastActiveNotePath) !== null,
	};
	const there = Object.entries(things).filter(([, kept]) => kept);
	return there.map(([name]) => name);
}

beforeEach(async () => {
	databaseOf = stubIndexedDb();
	caches = new FakeCacheStorage();
	vi.stubGlobal("caches", caches);
	openHostedFront();
	setAccountCookie(NORA);
	resetPagePersonForTests();
	expect(pageAccount()).toBe(NORA);
	vi.mocked(openPage).mockReset();
	vi.spyOn(console, "warn").mockImplementation(() => {});
	await writeCache("head", [], LIST);
	outbox().set(EDIT, {});
	outbox().set(OMARS_EDIT, {});
	await caches.open(accountCacheName("nora"));
	localStorage.setItem(KEYS.lastActiveNotePath, "bread.md");
	localStorage.setItem(KEYS.theme, "dark");
	expect(await left()).toEqual(["list", "edit", "note", "setting"]);
});

afterEach(() => {
	leaveHostedFront();
	resetPagePersonForTests();
	localStorage.clear();
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("leaving nothing behind in this browser", () => {
	it("takes the person's list, notes, unsent changes and settings", async () => {
		await leaveNothingBehind();

		expect(await left()).toEqual([]);
		expect(localStorage.getItem(KEYS.theme)).toBe("dark");
		expect(outbox().has(OMARS_EDIT)).toBe(true);
		expect(console.warn).not.toHaveBeenCalled();
	});

	it("says what could not be deleted, and holds nobody up", async () => {
		vi.stubGlobal("indexedDB", {
			open: () => {
				throw new Error("blocked");
			},
		});
		await leaveNothingBehind();

		expect(localStorage.getItem(KEYS.lastActiveNotePath)).toBeNull();
		expect(console.warn).toHaveBeenCalledWith(
			"[account] Some offline notes could not be deleted:",
			expect.any(Error),
		);
	});

	it("doesn't wait for storage that never answers", async () => {
		vi.useFakeTimers();
		vi.stubGlobal("indexedDB", { open: () => ({}) });
		const done = vi.fn();
		void leaveNothingBehind().then(done);
		await vi.advanceTimersByTimeAsync(4_000);
		expect(done).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2_000);
		expect(done).toHaveBeenCalledOnce();
	});
});

describe("a page whose person was logged out from another browser (TOL-677)", () => {
	it("goes to the log-in and leaves nothing of them", async () => {
		onLoggedOut(leaveNothingBehind);
		setAccountCookie("none");
		vi.mocked(openPage).mockImplementation(() => {
			expect(localStorage.getItem(KEYS.lastActiveNotePath)).toBeNull();
			expect(outbox().has(EDIT)).toBe(false);
			expect(lists().has(LIST)).toBe(false);
		});

		expect(isStillTheirs()).toBe(false);
		await vi.waitFor(() => expect(openPage).toHaveBeenCalledWith("/login"));
		expect(await left()).toEqual([]);
		expect(outbox().has(OMARS_EDIT)).toBe(true);
	});
});
