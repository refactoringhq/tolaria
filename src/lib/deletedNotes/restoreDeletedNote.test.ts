import { describe, expect, it, vi } from "vitest";
import type { DeletedNote } from "../../../packages/protocol/src/index";
import { deletedNote } from "./deletedNotes.testUtils";
import { deletedSince, restoreDeletedNote } from "./restoreDeletedNote";

const VENUES = deletedNote();

function server(listed: DeletedNote[]) {
	return {
		deleted: vi.fn(async () => listed),
		restore: vi.fn(async () => "restored" as const),
	};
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

describe("restoreDeletedNote", () => {
	it("brings the note back as it was before its deletion", async () => {
		const client = server([VENUES]);

		expect(await restoreDeletedNote(client, VENUES)).toBe("restored");

		expect(client.restore).toHaveBeenCalledWith(VENUES.path, VENUES.checkpoint);
	});

	it("asks from a moment before the deletion on, so that the note itself is in the answer", async () => {
		const client = server([VENUES]);

		await restoreDeletedNote(client, VENUES);

		expect(client.deleted).toHaveBeenCalledWith(
			new Date("2026-12-26T09:59:59.000Z"),
		);
	});

	it("changes nothing when a newer note is in its place", async () => {
		const client = server([deletedNote({ path: "workshops/another.md" })]);

		expect(await restoreDeletedNote(client, VENUES)).toBe("taken");

		expect(client.restore).not.toHaveBeenCalled();
	});

	it("passes on that the server can't be reached", async () => {
		const client = server([VENUES]);
		client.restore.mockRejectedValue(new Error("offline"));

		await expect(restoreDeletedNote(client, VENUES)).rejects.toThrow("offline");
	});
});
