import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestWorkspaceContext } from "../lib/aiWorkspaceContextSignals";
import type { SidebarSelection } from "../types";
import { DEFAULT_ALL_NOTES_FILE_VISIBILITY } from "../utils/allNotesFileVisibility";
import { normalizeVaultEntry } from "../utils/vaultMetadataNormalization";
import type { Tab } from "./useTabManagement";

const publishMock = vi.hoisted(() => vi.fn());

vi.mock("../lib/aiWorkspaceWindowSharedContext", () => ({
	publishAiWorkspaceWindowSharedContext: publishMock,
}));

import {
	AI_WORKSPACE_CONTEXT_PUBLISH_DELAY_MS,
	useAiWorkspacePublishedContext,
} from "./useAiWorkspacePublishedContext";

const entry = normalizeVaultEntry({
	path: "/vault/note.md",
	title: "Note",
	isA: "Note",
});
const selection: SidebarSelection = { kind: "filter", filter: "all" };
const context = { vaultPath: "/vault" };

function tabWithContent(content: string): Tab {
	return { entry, content };
}

function renderPublishedContext(content: string) {
	return renderHook(
		({ tab }: { tab: Tab }) =>
			useAiWorkspacePublishedContext({
				activeTab: tab,
				allNotesFileVisibility: DEFAULT_ALL_NOTES_FILE_VISIBILITY,
				context,
				effectiveSelection: selection,
				entries: [entry],
				inboxPeriod: "all",
				tabs: [tab],
				views: [],
			}),
		{ initialProps: { tab: tabWithContent(content) } },
	);
}

const channel = {
	postMessage: vi.fn(),
	onmessage: null as ((event: MessageEvent) => void) | null,
	close: vi.fn(),
};

function requestContext() {
	channel.onmessage?.(new MessageEvent("message", { data: "request" }));
}

describe("useAiWorkspacePublishedContext", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.clearAllMocks();
		channel.onmessage = null;
		vi.stubGlobal(
			"BroadcastChannel",
			class {
				set onmessage(handler: typeof channel.onmessage) {
					channel.onmessage = handler;
				}
				postMessage = channel.postMessage;
				close = channel.close;
			},
		);
	});

	afterEach(() => {
		cleanup();
		vi.unstubAllGlobals();
		vi.useRealTimers();
	});

	it("keeps the docked list without sending the vault to an absent pop-out", () => {
		const { result } = renderPublishedContext("# Note");
		vi.advanceTimersByTime(AI_WORKSPACE_CONTEXT_PUBLISH_DELAY_MS);
		expect(result.current.noteList).toEqual([
			{ path: entry.path, title: entry.title, type: "Note" },
		]);
		expect(publishMock).not.toHaveBeenCalled();
	});

	it("answers a late pop-out with the latest note and stops after it closes", () => {
		const { rerender } = renderPublishedContext("old");
		vi.advanceTimersByTime(1000);
		rerender({ tab: tabWithContent("current") });
		requestContext();
		requestContext();
		vi.advanceTimersByTime(10);
		expect(publishMock).toHaveBeenCalledTimes(1);
		expect(publishMock).toHaveBeenCalledWith(
			expect.objectContaining({ activeNoteContent: "current" }),
		);
		rerender({ tab: tabWithContent("new") });
		vi.advanceTimersByTime(1000);
		expect(publishMock).toHaveBeenCalledTimes(1);
	});

	it("coalesces a burst of editor flushes into one cross-window publish", () => {
		const { rerender } = renderPublishedContext("# Note\n\na");
		rerender({ tab: tabWithContent("# Note\n\nab") });
		rerender({ tab: tabWithContent("# Note\n\nabc") });

		expect(publishMock).not.toHaveBeenCalled();

		vi.advanceTimersByTime(AI_WORKSPACE_CONTEXT_PUBLISH_DELAY_MS);

		expect(channel.postMessage).toHaveBeenCalledExactlyOnceWith("available");
		requestContext();
		vi.advanceTimersByTime(10);
		expect(publishMock).toHaveBeenCalledTimes(1);
		expect(publishMock.mock.calls[0][0]).toMatchObject({
			activeNoteContent: "# Note\n\nabc",
			vaultPath: "/vault",
		});
	});

	it("requests on subscribe and on the next change, then disconnects", () => {
		const stop = requestWorkspaceContext();
		expect(channel.postMessage).toHaveBeenCalledExactlyOnceWith("request");
		channel.onmessage?.(new MessageEvent("message", { data: "available" }));
		expect(channel.postMessage).toHaveBeenCalledTimes(2);
		stop();
		expect(channel.close).toHaveBeenCalledOnce();
		window.dispatchEvent(new Event("pageshow"));
		expect(channel.postMessage).toHaveBeenCalledTimes(2);
	});

	it("uses storage signals when broadcast channels are unavailable", () => {
		vi.stubGlobal("BroadcastChannel", undefined);
		const { unmount } = renderPublishedContext("storage");
		const request = () =>
			window.dispatchEvent(
				new StorageEvent("storage", {
					key: "tolaria-ai-workspace-context-signals",
					newValue: "request",
				}),
			);
		request();
		vi.advanceTimersByTime(10);
		expect(publishMock).toHaveBeenCalledOnce();
		unmount();
		request();
		vi.advanceTimersByTime(10);
		expect(publishMock).toHaveBeenCalledOnce();
	});

	it("drops a pending publish when the window unmounts", () => {
		const { unmount } = renderPublishedContext("# Note");
		requestContext();
		unmount();

		vi.advanceTimersByTime(AI_WORKSPACE_CONTEXT_PUBLISH_DELAY_MS);

		expect(publishMock).not.toHaveBeenCalled();
	});
});
