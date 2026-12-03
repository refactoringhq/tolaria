import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { GitCommit } from "../../types";
import { GitHistoryPanel } from "./GitHistoryPanel";

describe("GitHistoryPanel note targeting", () => {
	it("requests the selected note's commit diff", () => {
		const onViewCommitDiff = vi.fn();
		const requestListener = vi.fn();
		window.addEventListener(
			"tolaria:commit-diff-target-request",
			requestListener,
		);
		const commit: GitCommit = {
			hash: "abc1234567890",
			shortHash: "abc1234",
			message: "Update note",
			author: "Author",
			date: 1_700_000_000,
		};

		render(
			<GitHistoryPanel
				commits={[commit]}
				path="/vault/note.md"
				onViewCommitDiff={onViewCommitDiff}
			/>,
		);
		fireEvent.click(
			screen.getByRole("button", { name: /abc1234.*Update note/ }),
		);

		expect(onViewCommitDiff).toHaveBeenCalledWith(
			"abc1234567890",
			"/vault/note.md",
		);
		expect(requestListener).toHaveBeenCalledWith(
			expect.objectContaining({
				detail: { path: "/vault/note.md", commitHash: "abc1234567890" },
			}),
		);
		window.removeEventListener(
			"tolaria:commit-diff-target-request",
			requestListener,
		);
	});
});
