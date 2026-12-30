import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	NORA,
	openHostedFront,
	stubFront,
} from "../account/account.testUtils";
import { resetAccountForTests } from "../account/accountStore";
import { registerLiveNoteDocument } from "../liveNoteDocuments";
import { liveNote } from "../liveNoteDocuments.testUtils";
import { VAULT_ENTRIES_STALE_EVENT } from "../vaultEntriesStale";
import { memoryOfflineEditStorage } from "./offlineEditStorage.testUtils";
import {
	keepOfflineEdit,
	offlineEdits,
	resetOfflineEditsForTests,
} from "./offlineEdits";
import { startWebOfflineEditSync } from "./offlineNoteWrites";
import { resumeAfterLogIn, resumeWhenBack } from "./sessionResume";

const written = () => new Response("{}", { headers: { etag: '"rev-2"' } });
const refusedWith = (status: number) => () => new Response("", { status });
const asNora = { "/api/account": () => Response.json(NORA) };

/** The changes sent to the front. */
const sentTo = ({ mock }: ReturnType<typeof stubFront>) =>
	mock.calls.filter(([, init]) => init?.method === "PUT");

const endSession = () =>
	resetAccountForTests({ status: "logged_out", account: NORA });
const logInAgain = () =>
	resetAccountForTests({ status: "ready", account: NORA });

const typeWhileLoggedOut = async (...paths: string[]) => {
	for (const path of paths)
		await keepOfflineEdit({
			path,
			content: `typed into ${path}`,
			baseRevision: "rev-1",
		});
};

beforeEach(() => {
	resetOfflineEditsForTests(memoryOfflineEditStorage());
	openHostedFront();
	resetAccountForTests({ status: "ready", account: NORA });
	vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
	resetAccountForTests();
	leaveHostedFront();
	vi.restoreAllMocks();
});

describe("logging in again after the session ended (TOL-639)", () => {
	it("sends what waited, says how much it was, and lists the notes again", async () => {
		const fetch = stubFront({
			...asNora,
			"https://front.test/v1/files/a.md": written,
			"https://front.test/v1/files/b.md": written,
		});
		const listAgain = vi.fn();
		window.addEventListener(VAULT_ENTRIES_STALE_EVENT, listAgain);
		await typeWhileLoggedOut("a.md", "b.md");

		await expect(resumeAfterLogIn()).resolves.toBe(2);

		window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, listAgain);
		expect(offlineEdits()).toEqual([]);
		expect(sentTo(fetch)).toHaveLength(2);
		expect(listAgain).toHaveBeenCalled();
	});

	it("has nothing to say when nothing waited", async () => {
		const fetch = stubFront({});
		await expect(resumeAfterLogIn()).resolves.toBe(0);
		expect(fetch).not.toHaveBeenCalled();
	});

	it("lets an open note send its own changes as soon as it is connected again", async () => {
		const fetch = stubFront(asNora);
		const open = liveNote("open.md", "offline");
		open.provider.reconnect.mockImplementation(() =>
			open.provider.become("synced"),
		);
		const unregister = registerLiveNoteDocument(open);
		await keepOfflineEdit({
			path: "open.md",
			content: "live",
			baseRevision: "rev-1",
			live: true,
		});

		await expect(resumeAfterLogIn()).resolves.toBe(1);

		unregister();
		expect(offlineEdits()).toEqual([]);
		expect(sentTo(fetch)).toEqual([]);
	});

	it.each([
		["could not be sent yet", 503, ["a.md"]],
		["was refused for good", 403, []],
	])("does not count what %s", async (_label, status, left) => {
		stubFront({
			"https://front.test/v1/files/a.md": refusedWith(status),
			"https://front.test/v1/files/b.md": written,
		});
		await typeWhileLoggedOut("a.md", "b.md");
		await expect(resumeAfterLogIn()).resolves.toBe(1);
		expect(offlineEdits().map(({ path }) => path)).toEqual(left);
	});
});

describe("a page whose session comes back (TOL-639)", () => {
	it("goes on every time, and tells how much it sent", async () => {
		stubFront({ "https://front.test/v1/files/a.md": written });
		const onResumed = vi.fn();
		const stop = resumeWhenBack(onResumed);
		endSession();
		await typeWhileLoggedOut("a.md");
		logInAgain();
		await vi.waitFor(() => expect(onResumed.mock.calls).toEqual([[1]]));
		endSession();
		logInAgain();
		await vi.waitFor(() => expect(onResumed.mock.calls).toEqual([[1], [0]]));
		stop();
		endSession();
		logInAgain();
		await Promise.resolve();
		expect(onResumed).toHaveBeenCalledTimes(2);
	});

	it("sends nothing for somebody who logs out instead", async () => {
		const fetch = stubFront({ "https://front.test/v1/files/a.md": written });
		const onResumed = vi.fn();
		const stop = resumeWhenBack(onResumed);
		endSession();
		await typeWhileLoggedOut("a.md");
		resetAccountForTests({ status: "unknown", account: null });
		logInAgain();
		await Promise.resolve();
		stop();
		expect(onResumed).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("the outbox without a session (TOL-639)", () => {
	it("waits for the session, and keeps trying when the first try after it fails", async () => {
		vi.useFakeTimers();
		let session = refusedWith(401);
		let answer = refusedWith(503);
		const fetch = stubFront({
			"/api/account": () => session(),
			"https://front.test/v1/files/a.md": () => answer(),
		});
		const stop = startWebOfflineEditSync(window);
		endSession();
		await typeWhileLoggedOut("a.md");
		window.dispatchEvent(new Event("online"));
		await vi.advanceTimersByTimeAsync(20_000);
		expect(sentTo(fetch)).toEqual([]);

		session = asNora["/api/account"];
		logInAgain();
		await vi.waitFor(() => expect(sentTo(fetch)).toHaveLength(1));
		answer = written;
		await vi.advanceTimersByTimeAsync(20_000);
		stop();
		vi.useRealTimers();
		expect(offlineEdits()).toEqual([]);
	});
});
