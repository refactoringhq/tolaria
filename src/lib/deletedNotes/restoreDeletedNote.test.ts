import { describe, expect, it, vi } from "vitest";
import type { RemoteNoteHistory } from "../../../packages/collab-client/src/remoteHistory";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import { deletedNote } from "./deletedNotes.testUtils";
import { restoreDeletedNote } from "./restoreDeletedNote";

const VENUES = deletedNote();

function server() {
	return {
		restore: vi
			.fn<RemoteNoteHistory["restore"]>()
			.mockResolvedValue("restored"),
	};
}

describe("restoreDeletedNote", () => {
	it("brings the note back as it was before its deletion, only while its place is free", async () => {
		const client = server();

		expect(await restoreDeletedNote(client, VENUES)).toBe("restored");

		expect(client.restore).toHaveBeenCalledExactlyOnceWith(
			VENUES.path,
			VENUES.checkpoint,
			{ ifAbsent: true },
		);
	});

	it("tells when the server refused because something is in its place", async () => {
		const client = server();
		client.restore.mockRejectedValue(new RemoteError(409, "taken"));

		expect(await restoreDeletedNote(client, VENUES)).toBe("taken");
	});

	it.each([
		["another refusal", new RemoteError(403, "forbidden")],
		["a server out of reach", new TypeError("Failed to fetch")],
	])("passes on %s", async (_, problem) => {
		const client = server();
		client.restore.mockRejectedValue(problem);

		await expect(restoreDeletedNote(client, VENUES)).rejects.toBe(problem);
	});
});
