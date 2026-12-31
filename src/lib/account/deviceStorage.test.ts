import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_STORAGE_KEYS } from "../../constants/appStorage";
import { stubIndexedDb } from "../offline/fakeIndexedDb.testUtils";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	setAccountCookie,
} from "./account.testUtils";
import { rememberAccount } from "./accountMemory";
import { claimDevice } from "./deviceStorage";
import { resetPagePersonForTests } from "./pagePerson";

const { deviceOwner, lastActiveNotePath, theme } = APP_STORAGE_KEYS;
const NORAS_EDIT = "account:u_nora\u0001snapshot\u0001a.md";
const OMARS_EDIT = "account:u_omar\u0001snapshot\u0001b.md";
let outbox: Map<string, unknown>;

/** The page loads in a browser whose cookie says `cookie`. */
function startAs(cookie: string | null, path = "/"): void {
	openHostedFront(path);
	setAccountCookie(cookie);
	resetPagePersonForTests();
	claimDevice();
}

/** What Nora left behind: her last note, a chat and an unsent change. */
function leaveThings(): void {
	localStorage.setItem(lastActiveNotePath, "diary.md");
	localStorage.setItem("tolaria:ai-workspace-sessions:v1", "{}");
	localStorage.setItem(theme, "dark");
	outbox.set(NORAS_EDIT, {});
	outbox.set(OMARS_EDIT, {});
}

function settings(): string[] {
	return Object.keys(localStorage).sort();
}

const HERS = [
	"tolaria:ai-workspace-sessions:v1",
	deviceOwner,
	lastActiveNotePath,
	theme,
].sort();

beforeEach(() => {
	vi.stubGlobal("localStorage", window.localStorage);
	localStorage.clear();
	outbox = stubIndexedDb()("tolaria-offline-edits");
});

afterEach(() => {
	leaveHostedFront();
	resetPagePersonForTests();
	vi.restoreAllMocks();
});

describe("whose things this browser remembers", () => {
	it("keeps them for the same person", () => {
		startAs("u_nora");
		leaveThings();
		startAs("u_nora");
		expect(settings()).toEqual(HERS);
		expect(localStorage.getItem(deviceOwner)).toBe("u_nora");
	});

	it("forgets them for somebody else and keeps the unsent changes", async () => {
		startAs("u_nora");
		leaveThings();
		startAs("u_omar");
		expect(settings()).toEqual([theme, deviceOwner].sort());
		expect(localStorage.getItem(deviceOwner)).toBe("u_omar");
		await Promise.resolve();
		expect([...outbox.keys()]).toEqual([NORAS_EDIT, OMARS_EDIT]);
	});

	it("gives up the unsent changes, too, of a person who logged out", async () => {
		startAs("u_nora");
		leaveThings();
		startAs("none");
		expect(settings()).toEqual([theme, deviceOwner].sort());
		await vi.waitFor(() => expect([...outbox.keys()]).toEqual([OMARS_EDIT]));
	});

	it.each([
		["nothing says who is here", null, "/"],
		["the page is a public link", "u_omar", "/links/abc/"],
	])("forgets nothing while %s", (_case, cookie, path) => {
		startAs("u_nora");
		leaveThings();
		startAs(cookie, path);
		expect(settings()).toEqual(HERS);
		expect(localStorage.getItem(deviceOwner)).toBe("u_nora");
	});

	it("knows the owner of what an earlier version left by its names", () => {
		openHostedFront();
		setAccountCookie("u_nora");
		rememberAccount(NORA);
		leaveThings();
		startAs("u_nora");
		expect(localStorage.getItem(lastActiveNotePath)).toBe("diary.md");
	});

	it("forgets what nobody's name is on", () => {
		leaveThings();
		startAs("u_nora");
		expect(settings()).toEqual([theme, deviceOwner].sort());
	});

	it("reports unsent changes that can't be given up", async () => {
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
		startAs("u_nora");
		vi.stubGlobal("indexedDB", {
			open: () => {
				throw new Error("blocked");
			},
		});
		startAs("none");
		await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
	});
});
