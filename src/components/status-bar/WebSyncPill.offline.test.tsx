import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { replayOfflineEdits } from "../../lib/offline/offlineEditReplay";
import {
	keepOfflineEdit,
	resetOfflineEditsForTests,
} from "../../lib/offline/offlineEdits";
import { memoryOfflineEditStorage } from "../../lib/offline/offlineEditStorage.testUtils";
import { WebSyncPill } from "./WebSyncPill";

describe("WebSyncPill after offline edits are sent (TOL-422)", () => {
	it("says the offline changes became the conflict copy and the note kept the server's version", async () => {
		resetOfflineEditsForTests(memoryOfflineEditStorage());
		render(<WebSyncPill isOffline={false} isReloading={false} locale="en" />);
		await keepOfflineEdit({ path: "idea.md", content: "offline", baseRevision: "rev-1" });

		await act(async () => {
			await replayOfflineEdits({
				files: {
					write: async () => ({
						status: "conflict",
						current: null,
						copyPath: "idea (conflict 2026-11-29 2300).md",
					}),
				},
				isLive: () => false,
			});
		});

		const pill = screen.getByTestId("status-sync-pill");
		expect(pill).toHaveAttribute("data-state", "conflict");
		expect(pill.getAttribute("title")).toContain("your offline changes were saved as");
		expect(screen.getByTestId("conflict-copy-notice")).toHaveTextContent(
			"saved as idea (conflict 2026-11-29 2300).md. The note keeps the server's version.",
		);
	});
});
