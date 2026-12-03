import { describe, expect, it } from "vitest";
import { linkedFolderSyncBlocked } from "./workspaceSyncReadiness";

describe("linked-folder background sync readiness", () => {
	it.each(["failed", "saveFailed"] as const)(
		"pauses automatic retries after %s",
		(status) => {
			expect(linkedFolderSyncBlocked(false, status)).toBe(true);
		},
	);

	it("keeps existing blocks and permits syncing after recovery", () => {
		expect(linkedFolderSyncBlocked(true, "synced")).toBe(true);
		expect(linkedFolderSyncBlocked(false, "synced")).toBe(false);
	});
});
