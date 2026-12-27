import { vi } from "vitest";
import * as Y from "yjs";
import type { CollabStatus } from "../../packages/collab-client/src/collabProvider";
import type { LiveNoteDocument } from "./liveNoteDocuments";

/** A connection to the server whose status the test decides. */
class SteeredConnection {
	readonly reconnect = vi.fn();
	status: CollabStatus;
	private readonly listeners = new Set<(status: CollabStatus) => void>();

	constructor(status: CollabStatus) {
		this.status = status;
	}

	onStatus(listener: (status: CollabStatus) => void): () => void {
		this.listeners.add(listener);
		listener(this.status);
		return () => {
			this.listeners.delete(listener);
		};
	}

	whenSynced(): Promise<void> {
		return new Promise((resolve) => {
			this.onStatus((status) => {
				if (status === "synced") resolve();
			});
		});
	}

	become(status: CollabStatus): void {
		this.status = status;
		for (const listener of this.listeners) listener(status);
	}
}

export interface LiveNote extends LiveNoteDocument {
	path: string;
	readonly provider: SteeredConnection;
}

/** Tests: a note open as a live document, in step with the server unless told otherwise. */
export function liveNote(
	path: string,
	status: CollabStatus = "synced",
	doc = new Y.Doc(),
): LiveNote {
	return { path, doc, provider: new SteeredConnection(status) };
}
