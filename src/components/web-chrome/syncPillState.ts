import type { CollabStatus } from "../../../packages/collab-client/src/collabProvider";
import type { TranslationKey } from "../../lib/i18n";
import { resolveBrowserBackendKind } from "../../lib/platformCapabilities";
import { isTauri } from "../../mock-tauri";

/** What goes wrong with the user's changes: all that the web says about syncing. */
export type SyncProblem = "offline" | "conflict";

/** How syncing goes in a browser, where the desktop has its Git sync. */
export type SyncPillState = "connecting" | "syncing" | "synced" | SyncProblem;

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

/** The icon of the live page's pill spins in these states. */
export function isSyncPillBusy(state: SyncPillState): boolean {
	return state === "connecting" || state === "syncing";
}

/** The cloud syncs by itself, so only these states show. */
export function isSyncProblem(state: SyncPillState): state is SyncProblem {
	return state === "offline" || state === "conflict";
}

/** The problem in a word or two; the sentence behind it is `syncProblemDescription`. */
export function syncProblemLabel(problem: SyncProblem): TranslationKey {
	return problem === "offline"
		? "status.offline.label"
		: "status.sync.conflict";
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

/**
 * The problem in a sentence. Offline depends on what is offline: without a network the web
 * vault keeps edits on this device until it reconnects (TOL-422).
 */
export function syncProblemDescription(
	problem: SyncProblem,
	browserOffline: boolean,
	conflictMessage: TranslationKey,
): TranslationKey {
	if (problem === "conflict") return conflictMessage;
	return browserOffline ? "status.offline.keptTitle" : "collab.status.offline";
}

/** The browser build talking to a Tolaria server, which keeps the vault in sync by itself. */
export function isRemoteBrowserShell(): boolean {
	return !isTauri() && resolveBrowserBackendKind() === "remote";
}
