import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import type { RemoteBindings } from "../../../packages/collab-client/src/remoteVaultBackend";
import { DOC_META, DOC_META_MAP } from "../../../packages/protocol/src/index";
import { publishActiveCollabDocument } from "../../lib/activeCollabDocument";
import { replayOfflineEdits } from "../../lib/offline/offlineEditReplay";
import { memoryOfflineEditStorage } from "../../lib/offline/offlineEditStorage.testUtils";
import {
	keepOfflineEdit,
	resetOfflineEditsForTests,
} from "../../lib/offline/offlineEdits";
import type { VaultCollabDoc } from "../../lib/vaultBackend/types";
import { VAULT_ENTRIES_STALE_EVENT } from "../../lib/vaultEntriesStale";
import { WebWorkspaceNotices } from "./WebWorkspaceNotices";

let withdraw: (() => void) | null = null;

/** The metadata of the open note's live document, where the server names conflict copies. */
function openNoteMetadata() {
	const doc = new Y.Doc();
	withdraw = publishActiveCollabDocument({
		doc,
		provider: null,
	} as unknown as VaultCollabDoc<RemoteBindings>);
	return doc.getMap<string>(DOC_META_MAP);
}

function renderNotices(isOffline = false) {
	render(
		<WebWorkspaceNotices
			sync={{ isOffline, isReloading: false, locale: "en" }}
			webDialog="none"
			onWebDialogChange={() => {}}
		/>,
	);
}

describe("the web's notices", () => {
	afterEach(() => {
		withdraw?.();
		withdraw = null;
	});

	it("announce that there is no network, wherever the pill is", () => {
		renderNotices(true);
		expect(screen.getByTestId("sync-status")).toHaveTextContent("Offline");
	});

	it("name the conflict copy the server kept, and list the vault again", () => {
		const stale = vi.fn();
		window.addEventListener(VAULT_ENTRIES_STALE_EVENT, stale);
		const metadata = openNoteMetadata();
		renderNotices();
		expect(screen.queryByTestId("conflict-copy-notice")).toBeNull();

		act(() => {
			metadata.set(
				DOC_META.conflictCopy,
				"notes/idea (conflict 2026-10-24 2210).md",
			);
		});

		const notice = screen.getByTestId("conflict-copy-notice");
		expect(notice).toHaveTextContent("Conflict copy saved");
		expect(notice).toHaveTextContent(
			"saved as idea (conflict 2026-10-24 2210).md. The note keeps your edits.",
		);
		expect(stale).toHaveBeenCalledTimes(1);
		window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, stale);
	});

	it("stay closed until the server names another conflict copy", () => {
		const metadata = openNoteMetadata();
		renderNotices();
		act(() => {
			metadata.set(DOC_META.conflictCopy, "idea (conflict 2026-10-24 2210).md");
		});

		fireEvent.click(screen.getByTestId("conflict-copy-notice-dismiss"));
		expect(screen.queryByTestId("conflict-copy-notice")).toBeNull();

		act(() => {
			metadata.set(DOC_META.conflictCopy, "idea (conflict 2026-10-24 2211).md");
		});
		expect(screen.getByTestId("conflict-copy-notice")).toHaveTextContent(
			"idea (conflict 2026-10-24 2211).md",
		);
	});

	it("say when offline changes became the copy and the note kept the server's version (TOL-422)", async () => {
		resetOfflineEditsForTests(memoryOfflineEditStorage());
		renderNotices();
		await keepOfflineEdit({
			path: "idea.md",
			content: "offline",
			baseRevision: "rev-1",
		});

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
				isInStep: () => false,
			});
		});

		const notice = screen.getByTestId("conflict-copy-notice");
		expect(notice).toHaveTextContent("your offline changes were saved as");
		expect(notice).toHaveTextContent(
			"idea (conflict 2026-11-29 2300).md. The note keeps the server's version.",
		);
	});
});
