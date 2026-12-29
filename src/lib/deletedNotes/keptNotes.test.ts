import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import { makeEntry } from "../../test-utils/noteListTestUtils";
import { bringBackNotes, keepNotes } from "./keptNotes";

const {
	createRemoteNote,
	isWebDisconnected,
	lastEditOf,
	lastVersionOf,
	read,
	restore,
} = vi.hoisted(() => ({
	createRemoteNote: vi.fn(),
	isWebDisconnected: vi.fn(),
	lastEditOf: vi.fn(),
	lastVersionOf: vi.fn(),
	read: vi.fn(),
	restore: vi.fn(),
}));

vi.mock("../../../packages/collab-client/src/remoteNoteLifecycle", () => ({
	lastVersionOf,
}));
vi.mock("../noteHistory/noteHistoryClient", () => ({
	noteHistoryClient: () => ({ restore }),
}));
vi.mock("../offline/offlineMode", () => ({ isWebDisconnected }));
vi.mock("../liveNoteEdits", () => ({ lastEditOf }));
vi.mock("../remoteNotes", async (original) => ({
	...(await original<typeof import("../remoteNotes")>()),
	createRemoteNote,
}));
vi.mock("../vaultBackend", () => ({
	createVaultBackend: () => ({ files: { read } }),
	hasRemoteVault: () => true,
}));

const NOW = Date.parse("2026-12-28T12:00:00.000Z");
const VENUES = makeEntry({
	path: "workshops/venue-shortlist.md",
	filename: "venue-shortlist.md",
	title: "Venue shortlist",
});
const AGENDA = makeEntry({
	path: "workshops/agenda.md",
	filename: "agenda.md",
	title: "Agenda",
});

function file(content: string, revision = "rev-1") {
	return { path: VENUES.path, content, revision };
}

beforeEach(() => {
	vi.useFakeTimers({ now: NOW });
	lastEditOf.mockReturnValue(null);
	lastVersionOf.mockReturnValue(null);
});

afterEach(() => {
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe("keeping notes before they are deleted", () => {
	it("takes their text from the server", async () => {
		read.mockImplementation(async (path: string) => ({
			...file(`# ${path}`),
			path,
		}));

		expect(await keepNotes([VENUES, AGENDA])).toEqual([
			{ entry: VENUES, content: "# workshops/venue-shortlist.md" },
			{ entry: AGENDA, content: "# workshops/agenda.md" },
		]);
	});

	it("waits until the server has written what was typed last", async () => {
		lastEditOf.mockReturnValue({ at: NOW - 1000, revision: "rev-1" });
		read
			.mockResolvedValueOnce(file("Two rooms"))
			.mockResolvedValueOnce(file("Two rooms"))
			.mockResolvedValueOnce(file("Two rooms, one garden", "rev-2"));

		const keeping = keepNotes([VENUES]);
		await vi.advanceTimersByTimeAsync(1000);

		expect(await keeping).toEqual([
			{ entry: VENUES, content: "Two rooms, one garden" },
		]);
	});

	it("doesn't wait when the last words were typed long ago", async () => {
		lastEditOf.mockReturnValue({ at: NOW - 60_000, revision: "rev-1" });
		read.mockResolvedValue(file("Two rooms"));

		expect(await keepNotes([VENUES])).toHaveLength(1);
		expect(read).toHaveBeenCalledOnce();
	});

	it("doesn't wait longer than the server takes to write", async () => {
		lastEditOf.mockReturnValue({ at: NOW, revision: "rev-1" });
		read.mockResolvedValue(file("Typed and taken back"));

		const keeping = keepNotes([VENUES]);
		await vi.advanceTimersByTimeAsync(8000);

		expect(await keeping).toEqual([
			{ entry: VENUES, content: "Typed and taken back" },
		]);
	});

	it("keeps nothing when a note can't be read, so that nothing is promised", async () => {
		read
			.mockResolvedValueOnce(file("Two rooms"))
			.mockRejectedValueOnce(new Error("offline"));

		expect(await keepNotes([VENUES, AGENDA])).toBeNull();
	});
});

describe("bringing deleted notes back", () => {
	const venues = { entry: VENUES, content: "Two rooms" };
	const agenda = { entry: AGENDA, content: "Welcome" };

	it("writes each one to its old place", async () => {
		createRemoteNote.mockImplementation(
			async ({ path }: { path: string }) => path,
		);

		expect(await bringBackNotes([venues, agenda])).toEqual([
			{ ...venues, oldPath: VENUES.path },
			{ ...agenda, oldPath: AGENDA.path },
		]);
		expect(createRemoteNote.mock.calls).toEqual([
			[{ path: VENUES.path, content: "Two rooms" }],
			[{ path: AGENDA.path, content: "Welcome" }],
		]);
	});

	it("says where the copy is when something else took the place", async () => {
		const copy = "workshops/venue-shortlist (conflict 2026-12-28).md";
		createRemoteNote.mockResolvedValue(copy);

		expect(await bringBackNotes([venues])).toEqual([
			{
				entry: {
					...VENUES,
					path: copy,
					filename: "venue-shortlist (conflict 2026-12-28).md",
				},
				content: "Two rooms",
				oldPath: VENUES.path,
			},
		]);
	});

	it("goes on with the others when one doesn't come back", async () => {
		createRemoteNote
			.mockRejectedValueOnce(new Error("refused"))
			.mockResolvedValueOnce(AGENDA.path);

		expect(await bringBackNotes([venues, agenda])).toEqual([
			{ ...agenda, oldPath: AGENDA.path },
		]);
	});
});

describe("bringing back the very note that was deleted", () => {
	const venues = { entry: VENUES, content: "Two rooms" };

	beforeEach(() => {
		lastVersionOf.mockImplementation((path: string) =>
			path === VENUES.path ? "checkpoint-7" : null,
		);
		createRemoteNote.mockResolvedValue(VENUES.path);
	});

	it("restores its last version, so that it is shared again with the same people", async () => {
		restore.mockResolvedValue("restored");

		expect(await bringBackNotes([venues])).toEqual([
			{ ...venues, oldPath: VENUES.path },
		]);
		expect(restore).toHaveBeenCalledExactlyOnceWith(
			VENUES.path,
			"checkpoint-7",
			{ ifAbsent: true },
		);
		expect(createRemoteNote).not.toHaveBeenCalled();
	});

	it.each([
		["something else took its place", new RemoteError(409, "taken")],
		["the server refuses", new RemoteError(404, "not found")],
		["the connection is lost", new TypeError("Failed to fetch")],
	])("writes its text when %s", async (_, problem) => {
		restore.mockRejectedValue(problem);

		expect(await bringBackNotes([venues])).toHaveLength(1);
		expect(createRemoteNote).toHaveBeenCalledExactlyOnceWith({
			path: VENUES.path,
			content: "Two rooms",
		});
	});

	it("writes its text while there is no connection, for the outbox to send", async () => {
		isWebDisconnected.mockReturnValue(true);

		expect(await bringBackNotes([venues])).toHaveLength(1);
		expect(restore).not.toHaveBeenCalled();
		expect(createRemoteNote).toHaveBeenCalledOnce();
	});
});
