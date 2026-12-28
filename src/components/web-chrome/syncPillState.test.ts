import { afterEach, describe, expect, it, vi } from "vitest";
import {
	isRemoteBrowserShell,
	isSyncPillBusy,
	isSyncProblem,
	resolveConflictCopy,
	resolveSyncPillState,
	type SyncPillInputs,
	type SyncProblem,
	syncProblemDescription,
	syncProblemLabel,
} from "./syncPillState";

const IDLE: SyncPillInputs = {
	collab: "synced",
	conflict: false,
	offline: false,
	reloading: false,
	unsent: null,
};

describe("resolveSyncPillState", () => {
	it.each<[string, Partial<SyncPillInputs>, string]>([
		["a synced document", {}, "synced"],
		["no document and nothing loading", { collab: null }, "synced"],
		["a document being opened", { collab: "opening" }, "connecting"],
		["a connecting provider", { collab: "connecting" }, "connecting"],
		["a closed provider", { collab: "closed" }, "connecting"],
		["a syncing provider", { collab: "syncing" }, "syncing"],
		["a background vault reload", { collab: null, reloading: true }, "syncing"],
		["a disconnected provider", { collab: "offline" }, "offline"],
		["no network", { offline: true, reloading: true }, "offline"],
		["a conflict copy", { conflict: true, offline: true }, "conflict"],
		["changes without a session", { collab: "offline", unsent: 2 }, "unsent"],
		[
			"no session, nothing to send",
			{ collab: "offline", unsent: 0 },
			"connecting",
		],
		["neither network nor session", { offline: true, unsent: 2 }, "offline"],
		[
			"a conflict copy without a session",
			{ conflict: true, unsent: 2 },
			"conflict",
		],
	])("shows %s", (_case, inputs, expected) => {
		expect(resolveSyncPillState({ ...IDLE, ...inputs })).toBe(expected);
	});
});

describe("isSyncPillBusy", () => {
	it("spins only while connecting or syncing", () => {
		expect(isSyncPillBusy("connecting")).toBe(true);
		expect(isSyncPillBusy("syncing")).toBe(true);
		expect(isSyncPillBusy("synced")).toBe(false);
		expect(isSyncPillBusy("offline")).toBe(false);
		expect(isSyncPillBusy("conflict")).toBe(false);
		expect(isSyncPillBusy("unsent")).toBe(false);
	});
});

describe("isSyncProblem", () => {
	it("is a state the user should know about", () => {
		expect(isSyncProblem("offline")).toBe(true);
		expect(isSyncProblem("conflict")).toBe(true);
		expect(isSyncProblem("unsent")).toBe(true);
		expect(isSyncProblem("connecting")).toBe(false);
		expect(isSyncProblem("syncing")).toBe(false);
		expect(isSyncProblem("synced")).toBe(false);
	});
});

describe("syncProblemLabel", () => {
	it.each<[SyncProblem, number | null, string]>([
		["offline", null, "status.offline.label"],
		["conflict", null, "status.sync.conflict"],
		["unsent", 1, "status.sync.unsentOne"],
		["unsent", 2, "status.sync.unsentMany"],
	])("names %s (%s)", (problem, unsent, label) => {
		expect(syncProblemLabel(problem, unsent)).toBe(label);
	});
});

describe("syncProblemDescription", () => {
	const describeProblem = (
		problem: SyncProblem,
		browserOffline: boolean,
	): string =>
		syncProblemDescription(
			problem,
			browserOffline,
			"collab.offlineConflictCopy",
		);

	it("explains what is offline", () => {
		expect(describeProblem("offline", true)).toBe("status.offline.keptTitle");
		expect(describeProblem("offline", false)).toBe("collab.status.offline");
	});

	it("says until when changes wait without a session (TOL-639)", () => {
		expect(describeProblem("unsent", false)).toBe(
			"status.sync.unsentDescription",
		);
	});

	it("says what a conflict copy holds, with or without a network", () => {
		expect(describeProblem("conflict", true)).toBe(
			"collab.offlineConflictCopy",
		);
		expect(describeProblem("conflict", false)).toBe(
			"collab.offlineConflictCopy",
		);
	});
});

describe("isRemoteBrowserShell", () => {
	afterEach(() => vi.unstubAllGlobals());

	it("is the browser build configured for a Tolaria server", () => {
		expect(isRemoteBrowserShell()).toBe(false);
		vi.stubGlobal("TOLARIA_REMOTE_URL", "https://example.com");
		vi.stubGlobal("TOLARIA_REMOTE_TOKEN", "token");
		expect(isRemoteBrowserShell()).toBe(true);
	});
});

describe("resolveConflictCopy (TOL-422)", () => {
	it("announces the live document's copy as a change from elsewhere", () => {
		expect(resolveConflictCopy("a 2.md", "b 2.md")).toEqual({
			path: "a 2.md",
			message: "collab.conflictCopy",
		});
		expect(resolveConflictCopy(undefined, undefined)).toEqual({
			path: undefined,
			message: "collab.conflictCopy",
		});
	});

	it("announces an offline edit's copy as this device's offline changes", () => {
		expect(resolveConflictCopy(undefined, "b 2.md")).toEqual({
			path: "b 2.md",
			message: "collab.offlineConflictCopy",
		});
	});

	it("announces a stale save's copy as changes to a version the note no longer had", () => {
		expect(resolveConflictCopy(undefined, "b 2.md", "stale")).toEqual({
			path: "b 2.md",
			message: "collab.staleSaveConflictCopy",
		});
	});
});
