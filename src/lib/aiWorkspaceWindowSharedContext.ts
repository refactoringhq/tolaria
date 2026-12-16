import type { VaultEntry } from "../types";
import type { NoteListItem } from "../utils/ai-context";
import type { AiWorkspaceWindowContext } from "../utils/openAiWorkspaceWindow";
import { requestWorkspaceContext } from "./aiWorkspaceContextSignals";
import { createCrossWindowPersistedStore } from "./crossWindowPersistedStore";

const STORAGE_KEY = "tolaria:ai-workspace-window-context:v1";
const BROADCAST_CHANNEL = "tolaria-ai-workspace-window-context";

export interface AiWorkspaceWindowSharedContext
	extends AiWorkspaceWindowContext {
	activeEntry?: VaultEntry | null;
	activeNoteContent?: string | null;
	entries?: VaultEntry[];
	noteList?: NoteListItem[];
	noteListFilter?: { type: string | null; query: string };
	openTabs?: VaultEntry[];
}

const EMPTY_CONTEXT: AiWorkspaceWindowSharedContext = {};

const contextStore =
	createCrossWindowPersistedStore<AiWorkspaceWindowSharedContext>({
		broadcastChannelName: BROADCAST_CHANNEL,
		broadcastMessage: { type: "ai-workspace-window-context-updated" },
		emptySnapshot: EMPTY_CONTEXT,
		// An idle window no longer updates the persisted value. Wait for a live
		// response instead of showing the previous session's note on first open.
		sanitizeStoredValue: (value, reason) =>
			reason === "initial" ? EMPTY_CONTEXT : sanitizeContext(value),
		storageKey: STORAGE_KEY,
	});

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isVaultEntry(value: unknown): value is VaultEntry {
	if (!isRecord(value)) return false;
	return (
		typeof value.path === "string" &&
		typeof value.filename === "string" &&
		typeof value.title === "string" &&
		Array.isArray(value.aliases)
	);
}

function isNoteListItem(value: unknown): value is NoteListItem {
	if (!isRecord(value)) return false;
	return (
		typeof value.path === "string" &&
		typeof value.title === "string" &&
		typeof value.type === "string"
	);
}

function sanitizeEntries(value: unknown): VaultEntry[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const entries = value.filter(isVaultEntry);
	return entries.length > 0 ? entries : undefined;
}

function sanitizeNoteList(value: unknown): NoteListItem[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const noteList = value.filter(isNoteListItem);
	return noteList.length > 0 ? noteList : undefined;
}

function sanitizeFilter(value: unknown) {
	if (!isRecord(value)) return undefined;
	return {
		type: typeof value.type === "string" ? value.type : null,
		query: typeof value.query === "string" ? value.query : "",
	};
}

function sanitizeContext(value: unknown): AiWorkspaceWindowSharedContext {
	if (!isRecord(value)) return EMPTY_CONTEXT;
	const activeEntry =
		value.activeEntry === null || isVaultEntry(value.activeEntry)
			? value.activeEntry
			: undefined;
	return {
		activeConversationId:
			typeof value.activeConversationId === "string"
				? value.activeConversationId
				: undefined,
		activeEntry,
		activeNoteContent:
			typeof value.activeNoteContent === "string"
				? value.activeNoteContent
				: null,
		entries: sanitizeEntries(value.entries),
		noteList: sanitizeNoteList(value.noteList),
		noteListFilter: sanitizeFilter(value.noteListFilter),
		openTabs: sanitizeEntries(value.openTabs),
		vaultPath:
			typeof value.vaultPath === "string" ? value.vaultPath : undefined,
		vaultPaths: Array.isArray(value.vaultPaths)
			? value.vaultPaths.filter(
					(item): item is string => typeof item === "string",
				)
			: undefined,
	};
}

function cloneEntryForWindowContext(entry: VaultEntry): VaultEntry {
	return {
		...entry,
		createdAt: entry.createdAt ?? null,
		modifiedAt: entry.modifiedAt ?? null,
		aliases: [...entry.aliases],
		belongsTo: [...entry.belongsTo],
		relatedTo: [...entry.relatedTo],
		outgoingLinks: [...entry.outgoingLinks],
		listPropertiesDisplay: [...entry.listPropertiesDisplay],
		properties: { ...entry.properties },
		relationships: Object.fromEntries(
			Object.entries(entry.relationships).map(([key, values]) => [
				key,
				[...values],
			]),
		),
	};
}

function cloneContextForWindow(
	nextContext: AiWorkspaceWindowSharedContext,
): AiWorkspaceWindowSharedContext {
	return {
		...nextContext,
		activeEntry: nextContext.activeEntry
			? cloneEntryForWindowContext(nextContext.activeEntry)
			: nextContext.activeEntry,
		entries: nextContext.entries?.map(cloneEntryForWindowContext),
		openTabs: nextContext.openTabs?.map(cloneEntryForWindowContext),
		noteList: nextContext.noteList?.map((item) => ({ ...item })),
		noteListFilter: nextContext.noteListFilter
			? { ...nextContext.noteListFilter }
			: nextContext.noteListFilter,
		vaultPaths: nextContext.vaultPaths
			? [...nextContext.vaultPaths]
			: nextContext.vaultPaths,
	};
}

export function aiWorkspaceWindowSharedContextSnapshot(): AiWorkspaceWindowSharedContext {
	return contextStore.getSnapshot();
}

export function subscribeAiWorkspaceWindowSharedContext(
	listener: () => void,
): () => void {
	const unsubscribe = contextStore.subscribe(listener);
	const stop = requestWorkspaceContext();
	return () => {
		stop();
		unsubscribe();
	};
}

export function publishAiWorkspaceWindowSharedContext(
	nextContext: AiWorkspaceWindowSharedContext,
): void {
	const snapshot = cloneContextForWindow(nextContext);
	// Storage events only fire when the serialized value changes. A reopened
	// storage-only consumer needs a response even if the note is unchanged.
	const message =
		typeof BroadcastChannel === "undefined"
			? { ...snapshot, deliveryId: crypto.randomUUID() }
			: snapshot;
	contextStore.publishSnapshot(message);
}

contextStore.ensureCrossWindowSync();
