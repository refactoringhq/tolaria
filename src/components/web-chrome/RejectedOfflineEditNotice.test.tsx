import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RemoteError } from "../../../packages/collab-client/src/remoteHttp";
import { replayOfflineEdits } from "../../lib/offline/offlineEditReplay";
import { memoryOfflineEditStorage } from "../../lib/offline/offlineEditStorage.testUtils";
import {
	keepOfflineEdit,
	rejectedOfflineEdits,
	resetOfflineEditsForTests,
} from "../../lib/offline/offlineEdits";
import { RejectedOfflineEditNotice } from "./RejectedOfflineEditNotice";

describe("an offline edit the server refused (TOL-422)", () => {
	it("tells the user, lets them copy the text, and lets it go once closed", async () => {
		vi.spyOn(console, "warn").mockImplementation(() => {});
		const writeText = vi.fn(async () => {});
		Object.assign(navigator, { clipboard: { writeText } });
		resetOfflineEditsForTests(memoryOfflineEditStorage());
		render(<RejectedOfflineEditNotice locale="en" />);
		await keepOfflineEdit({
			path: "projects/plan.md",
			content: "# Plan\n\ntyped offline",
			baseRevision: "rev-1",
		});

		await act(async () => {
			await replayOfflineEdits({
				files: {
					write: async () => {
						throw new RemoteError(403, "the server answered 403");
					},
				},
				isLive: () => false,
				isInStep: () => false,
			});
		});

		expect(
			screen.getByTestId("rejected-offline-edit-notice"),
		).toHaveTextContent("The server refused your offline changes to plan.md");
		await act(async () => {
			fireEvent.click(screen.getByTestId("rejected-offline-edit-copy"));
		});
		expect(writeText).toHaveBeenCalledWith("# Plan\n\ntyped offline");
		expect(screen.getByTestId("rejected-offline-edit-copy")).toHaveTextContent(
			"Copied",
		);

		await act(async () => {
			fireEvent.click(screen.getByTestId("rejected-offline-edit-dismiss"));
		});
		expect(screen.queryByTestId("rejected-offline-edit-notice")).toBeNull();
		expect(rejectedOfflineEdits()).toEqual([]);
		vi.restoreAllMocks();
	});
});
