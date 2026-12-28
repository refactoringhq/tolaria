import {
	DELETED_NOTES_CURSOR_PARAM,
	DELETED_NOTES_SINCE_PARAM,
	type DeletedNote,
	type DeletedNotesResponse,
	HISTORY_CHECKPOINT_PARAM,
	type NoteCheckpoint,
	type NoteHistoryResponse,
	type RestoreRequest,
	ROUTES,
	type WriteResult,
} from "../../protocol/src/index.ts";
import {
	assertVaultPath,
	encoded,
	malformed,
	ok,
	type Request,
} from "./remoteHttp.ts";

/**
 * A note's checkpoints on the Tolaria remote (protocol 1.11, TOL-421): list them, read one,
 * and restore one, which the server stores as a new checkpoint. Checkpoint ids are opaque.
 * A deleted note is read and restored the same way, from its last checkpoint (protocol 1.13).
 */
export interface RemoteNoteHistory {
	/** Newest first. */
	list(path: string): Promise<NoteCheckpoint[]>;
	/** The note's content at the checkpoint. */
	read(path: string, checkpoint: string): Promise<string>;
	/** `unchanged` when the note already had that content: no new checkpoint was made. */
	restore(
		path: string,
		checkpoint: string,
		options?: RestoreOptions,
	): Promise<RestoreOutcome>;
	/** One part of the notes that were deleted and are still gone, newest first. */
	deleted(part: DeletedNotesPart): Promise<DeletedNotesResponse>;
}

/** With `ifAbsent` the server refuses (409) to put the content over a note that is there. */
export type RestoreOptions = Pick<RestoreRequest, "ifAbsent">;

export type RestoreOutcome = "restored" | "unchanged";

export interface DeletedNotesPart {
	/** Leaves out what was deleted before this time; null for everything. */
	since: Date | null;
	/** The `next` of the part before; none for the first part. */
	cursor?: string;
}

const CHECKPOINT_FIELDS = ["id", "time", "author", "message"] as const;

function isCheckpoint(value: unknown): value is NoteCheckpoint {
	const record = value as Record<string, unknown> | null;
	return CHECKPOINT_FIELDS.every(
		(field) => typeof record?.[field] === "string",
	);
}

function isListOf<Item>(
	value: unknown,
	isItem: (item: unknown) => item is Item,
): value is Item[] {
	return Array.isArray(value) && value.every(isItem);
}

function checkpointsOf(body: unknown): NoteCheckpoint[] {
	const { checkpoints } = (body ?? {}) as Partial<NoteHistoryResponse>;
	if (isListOf(checkpoints, isCheckpoint)) return checkpoints;
	throw malformed("note history");
}

const DELETED_NOTE_FIELDS = [
	"path",
	"title",
	"deletedAt",
	"deletedBy",
	"checkpoint",
] as const;

function isDeletedNote(value: unknown): value is DeletedNote {
	const record = value as Record<string, unknown> | null;
	return DELETED_NOTE_FIELDS.every(
		(field) => typeof record?.[field] === "string",
	);
}

function isPlace(next: unknown): next is string | null {
	return next === null || typeof next === "string";
}

function deletedNotesOf(body: unknown): DeletedNotesResponse {
	const { notes, next } = (body ?? {}) as Partial<DeletedNotesResponse>;
	if (isListOf(notes, isDeletedNote) && isPlace(next)) return { notes, next };
	throw malformed("list of deleted notes");
}

function deletedPath({ since, cursor }: DeletedNotesPart): string {
	const query = new URLSearchParams();
	if (since) query.set(DELETED_NOTES_SINCE_PARAM, since.toISOString());
	if (cursor) query.set(DELETED_NOTES_CURSOR_PARAM, cursor);
	return [ROUTES.deleted, query.toString()].filter(Boolean).join("?");
}

function outcomeOf(body: unknown): RestoreOutcome {
	const { outcome } = (body ?? {}) as Partial<WriteResult>;
	if (typeof outcome !== "string") throw malformed("restore answer");
	return outcome === "unchanged" ? "unchanged" : "restored";
}

function historyPath(path: string): string {
	assertVaultPath(path);
	return `${ROUTES.history}/${encoded(path)}`;
}

export function remoteHistory(request: Request): RemoteNoteHistory {
	return {
		async list(path) {
			const response = await ok(await request(historyPath(path)));
			return checkpointsOf(await response.json().catch(() => null));
		},
		async read(path, checkpoint) {
			const query = `${HISTORY_CHECKPOINT_PARAM}=${encodeURIComponent(checkpoint)}`;
			const response = await ok(await request(`${historyPath(path)}?${query}`));
			return response.text();
		},
		async restore(path, checkpoint, options) {
			assertVaultPath(path);
			const body: RestoreRequest = { path, checkpoint, ...options };
			const init = {
				method: "POST",
				body: JSON.stringify(body),
				headers: { "content-type": "application/json" },
			};
			const response = await ok(await request(ROUTES.restore, init));
			return outcomeOf(await response.json().catch(() => null));
		},
		async deleted(part) {
			const response = await ok(await request(deletedPath(part)));
			return deletedNotesOf(await response.json().catch(() => null));
		},
	};
}
