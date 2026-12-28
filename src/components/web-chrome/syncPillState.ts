import type { CollabStatus } from "../../../packages/collab-client/src/collabProvider";
import type { TranslationKey } from "../../lib/i18n";
import { resolveBrowserBackendKind } from "../../lib/platformCapabilities";
import { isTauri } from "../../mock-tauri";

/** What goes wrong with the user's changes: all that the web says about syncing. */
export type SyncProblem = "offline" | "conflict" | "unsent";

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
	/** The notes with changes that wait until the person logs in again; null while their session holds. */
	unsent: number | null;
}

const PROBLEMS: ReadonlySet<SyncPillState> = new Set<SyncProblem>([
	"offline",
	"conflict",
	"unsent",
]);

const CONNECTING: ReadonlySet<SyncPillInputs["collab"]> = new Set([
	"opening",
	"connecting",
	"closed",
]);

/** What counts whatever the active note's own connection is like. */
function interruptionOf({
	conflict,
	offline,
	unsent,
}: SyncPillInputs): SyncPillState | null {
	if (conflict) return "conflict";
	if (offline) return "offline";
	if (unsent === null) return null;
	// Without a session no note is connected, which is news only once changes wait for it.
	return unsent > 0 ? "unsent" : "connecting";
}

export function resolveSyncPillState(inputs: SyncPillInputs): SyncPillState {
	const interruption = interruptionOf(inputs);
	if (interruption) return interruption;
	const { collab, reloading } = inputs;
	if (collab === "offline") return "offline";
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
	return PROBLEMS.has(state);
}

/** The problem in a word or two; the sentence behind it is `syncProblemDescription`. */
export function syncProblemLabel(
	problem: SyncProblem,
	unsent: number | null,
): TranslationKey {
	if (problem === "unsent")
		return unsent === 1 ? "status.sync.unsentOne" : "status.sync.unsentMany";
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
	if (problem === "unsent") return "status.sync.unsentDescription";
	return browserOffline ? "status.offline.keptTitle" : "collab.status.offline";
}

/** The browser build talking to a Tolaria server, which keeps the vault in sync by itself. */
export function isRemoteBrowserShell(): boolean {
	return !isTauri() && resolveBrowserBackendKind() === "remote";
}
