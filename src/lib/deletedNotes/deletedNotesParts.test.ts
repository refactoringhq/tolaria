import { describe, expect, it, vi } from "vitest";
import type { RemoteNoteHistory } from "../../../packages/collab-client/src/remoteHistory";
import { deletedNote } from "./deletedNotes.testUtils";
import {
	deletedSince,
	firstDeletedNotes,
	moreDeletedNotes,
} from "./deletedNotesParts";

const SINCE = new Date("2025-12-28T09:30:00.000Z");
const VENUES = deletedNote();
const BUDGET = deletedNote({ path: "budget.md", checkpoint: "b".repeat(40) });
const RETRO = deletedNote({ path: "retro.md", checkpoint: "c".repeat(40) });

function server(
	...answers: Awaited<ReturnType<RemoteNoteHistory["deleted"]>>[]
) {
	const deleted = vi.fn<RemoteNoteHistory["deleted"]>();
	for (const answer of answers) deleted.mockResolvedValueOnce(answer);
	return { deleted };
}

describe("deletedSince", () => {
	const now = new Date("2026-12-28T09:30:00.000Z");

	it("goes back as many months as the vault keeps", () => {
		expect(deletedSince(12, now)?.toISOString()).toBe(
			"2025-12-28T09:30:00.000Z",
		);
		expect(deletedSince(1, now)?.toISOString()).toBe(
			"2026-11-28T09:30:00.000Z",
		);
	});

	it("has no limit where the vault keeps everything", () => {
		expect(deletedSince(null, now)).toBeNull();
	});

	it("leaves the given time as it is", () => {
		deletedSince(12, now);
		expect(now.toISOString()).toBe("2026-12-28T09:30:00.000Z");
	});
});

describe("the list of deleted notes in parts", () => {
	it("begins with the newest ones", async () => {
		const client = server({ notes: [VENUES], next: "a.1" });

		expect(await firstDeletedNotes(client, SINCE)).toEqual({
			notes: [VENUES],
			since: SINCE,
			next: "a.1",
		});

		expect(client.deleted).toHaveBeenCalledExactlyOnceWith({ since: SINCE });
	});

	it("goes on where the part before ended, as far back as the first one", async () => {
		const client = server(
			{ notes: [VENUES], next: "a.1" },
			{ notes: [BUDGET], next: null },
		);

		const start = await firstDeletedNotes(client, SINCE);

		expect(await moreDeletedNotes(client, start, "a.1")).toEqual({
			notes: [VENUES, BUDGET],
			since: SINCE,
			next: null,
		});
		expect(client.deleted).toHaveBeenLastCalledWith({
			since: SINCE,
			cursor: "a.1",
		});
	});

	it("has a note that was deleted twice once, as it was deleted last", async () => {
		const earlier = { ...VENUES, checkpoint: "d".repeat(40) };
		const client = server({ notes: [earlier, RETRO], next: null });
		const start = { notes: [VENUES, BUDGET], since: null, next: "b.1" };

		const { notes } = await moreDeletedNotes(client, start, "b.1");

		expect(notes).toEqual([VENUES, BUDGET, RETRO]);
	});
});
