import type { CollabStatus } from "../../../packages/collab-client/src/collabProvider";
import type { TranslationKey } from "../../lib/i18n";
import { resolveBrowserBackendKind } from "../../lib/platformCapabilities";
import { isTauri } from "../../mock-tauri";

/** What the web status bar's sync pill shows, in place of the desktop's git controls. */
export type SyncPillState =
	| "connecting"
	| "syncing"
	| "synced"
	| "offline"
	| "conflict";

export interface SyncPillInputs {
	/** The active note's live document: its provider state, `opening` while it opens, or null. */
	collab: CollabStatus | "opening" | null;
	/** The server kept edits it could not merge as a conflict copy. */
	conflict: boolean;
	/** The browser has no network. */
	offline: boolean;
	/** The vault's notes are being loaded or reloaded in the background. */
	reloading: boolean;
}

const CONNECTING: ReadonlySet<SyncPillInputs["collab"]> = new Set([
	"opening",
	"connecting",
	"closed",
]);

export function resolveSyncPillState({
	collab,
	conflict,
	offline,
	reloading,
}: SyncPillInputs): SyncPillState {
	if (conflict) return "conflict";
	if (offline || collab === "offline") return "offline";
	if (CONNECTING.has(collab)) return "connecting";
	if (collab === "syncing" || reloading) return "syncing";
	return "synced";
}

/** The pill's icon spins in these states: the only reload and sync indicator on the web. */
export function isSyncPillBusy(state: SyncPillState): boolean {
	return state === "connecting" || state === "syncing";
}

const SYNC_PILL_LABELS = new Map<SyncPillState, TranslationKey>([
	["connecting", "collab.status.connecting"],
	["syncing", "collab.status.syncing"],
	["synced", "status.sync.synced"],
	["offline", "status.offline.label"],
	["conflict", "status.sync.conflict"],
]);

function stateLabel(state: SyncPillState): TranslationKey {
	return SYNC_PILL_LABELS.get(state) ?? "status.sync.synced";
}

/**
 * Without a network the web vault keeps edits on this device until it reconnects (TOL-422),
 * and the pill says so.
 */
export function syncPillLabel(
	state: SyncPillState,
	browserOffline: boolean,
): TranslationKey {
	return state === "offline" && browserOffline
		? "status.offline.keptLabel"
		: stateLabel(state);
}

export interface ConflictCopy {
	path: string | undefined;
	/** What the copy holds, for the notice and the pill's description. */
	message: TranslationKey;
}

/**
 * The conflict copy to announce: one the active live document names holds a change from
 * elsewhere (ADR 0290); one an offline edit became when it was sent holds this device's
 * offline edits, and one a save outside a live document became holds edits of a version the
 * note no longer had; either way the note kept the server's version (ADR 0315).
 */
export function resolveConflictCopy(
	live: string | undefined,
	offline: string | undefined,
	offlineKind: "offline" | "stale" = "offline",
): ConflictCopy {
	if (live !== undefined || offline === undefined)
		return { path: live, message: "collab.conflictCopy" };
	return {
		path: offline,
		message:
			offlineKind === "stale"
				? "collab.staleSaveConflictCopy"
				: "collab.offlineConflictCopy",
	};
}

/** The description behind the pill's label; offline depends on what is offline. */
export function syncPillDescription(
	state: SyncPillState,
	browserOffline: boolean,
	conflictMessage: TranslationKey = "collab.conflictCopy",
): TranslationKey {
	if (state === "offline")
		return browserOffline
			? "status.offline.keptTitle"
			: "collab.status.offline";
	if (state === "conflict") return conflictMessage;
	if (state === "synced") return "collab.status.synced";
	return stateLabel(state);
}

/** The browser build talking to a Tolaria server: the web status bar shows the sync pill. */
export function isRemoteBrowserShell(): boolean {
	return !isTauri() && resolveBrowserBackendKind() === "remote";
}
