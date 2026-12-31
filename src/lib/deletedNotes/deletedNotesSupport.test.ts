import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	leaveHostedFront,
	openHostedFront,
	stubFront,
} from "../account/account.testUtils";
import { AFTER_STARTUP_MS } from "../account/freshness";
import {
	askDeletedNotesSupport,
	keepsDeletedNotes,
	resetDeletedNotesSupportForTests,
	subscribeDeletedNotesSupport,
} from "./deletedNotesSupport";

const VAULT = "https://front.test/v1/vault";

function serverWith(...capabilities: string[]) {
	return stubFront({ [VAULT]: () => Response.json({ capabilities }) });
}

beforeEach(resetDeletedNotesSupportForTests);

afterEach(() => {
	vi.useRealTimers();
	leaveHostedFront();
	resetDeletedNotesSupportForTests();
});

describe("a server that keeps deleted notes", () => {
	it("is asked once, and nothing is offered before it has answered", async () => {
		openHostedFront();
		const fetch = serverWith("files.read", "history.deleted");
		expect(keepsDeletedNotes()).toBe(false);

		expect(await askDeletedNotesSupport()).toBe(true);
		expect(await askDeletedNotesSupport()).toBe(true);

		expect(keepsDeletedNotes()).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(fetch.mock.calls[0]?.[1]?.headers).toEqual({
			authorization: "Bearer via-front",
		});
	});

	it("tells whoever shows it, after the note list has loaded", async () => {
		vi.useFakeTimers();
		openHostedFront();
		serverWith("history.deleted");
		const changed = vi.fn();
		const leave = subscribeDeletedNotesSupport(changed);

		await vi.advanceTimersByTimeAsync(AFTER_STARTUP_MS - 1);
		expect(changed).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(changed).toHaveBeenCalledTimes(1);
		expect(keepsDeletedNotes()).toBe(true);
		leave();
	});
});

describe("a server that deletes for good", () => {
	it("offers nothing", async () => {
		openHostedFront();
		serverWith("files.read", "history.notes");

		expect(await askDeletedNotesSupport()).toBe(false);
		expect(keepsDeletedNotes()).toBe(false);
	});

	it("is taken for one that says nothing about it", async () => {
		openHostedFront();
		stubFront({ [VAULT]: () => Response.json({ vault: { name: "Notes" } }) });

		expect(await askDeletedNotesSupport()).toBe(false);
	});
});

describe("a server that can't be reached", () => {
	it("is asked again the next time", async () => {
		openHostedFront();
		stubFront({});
		expect(await askDeletedNotesSupport()).toBe(false);

		vi.stubGlobal("fetch", () => Promise.reject(new TypeError("offline")));
		expect(await askDeletedNotesSupport()).toBe(false);

		serverWith("history.deleted");
		expect(await askDeletedNotesSupport()).toBe(true);
	});
});

it("asks nobody on the desktop", async () => {
	const fetch = serverWith("history.deleted");
	const leave = subscribeDeletedNotesSupport(vi.fn());

	expect(await askDeletedNotesSupport()).toBe(false);

	expect(fetch).not.toHaveBeenCalled();
	leave();
});
