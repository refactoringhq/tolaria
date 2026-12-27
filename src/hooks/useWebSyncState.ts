import { useSyncExternalStore } from "react";
import type { CollabStatus } from "../../packages/collab-client/src/collabProvider";
import {
	type ConflictCopy,
	isSyncProblem,
	resolveConflictCopy,
	resolveSyncPillState,
	type SyncPillState,
	type SyncProblem,
	syncProblemDescription,
	syncProblemLabel,
} from "../components/web-chrome/syncPillState";
import {
	type ActiveCollabDocument,
	getActiveCollabDocument,
	subscribeActiveCollabDocument,
} from "../lib/activeCollabDocument";
import { type AppLocale, translate } from "../lib/i18n";
import { offlineConflictCopyKind } from "../lib/offline/offlineEditReplay";
import { useCollabStatus, useConflictCopy } from "./useCollabSyncState";
import { useOfflineConflictCopy, useUnsentChanges } from "./useWebOffline";

export interface WebSyncInputs {
	/** The browser has no network. */
	isOffline: boolean;
	/** The vault's notes are being loaded or reloaded in the background. */
	isReloading: boolean;
	locale: AppLocale;
}

export interface WebSyncProblem {
	kind: SyncProblem;
	label: string;
	/** What it means for the user's changes. */
	description: string;
}

export interface WebSyncState {
	state: SyncPillState;
	/** What the user has to know about it: nothing while the cloud syncs. */
	problem: WebSyncProblem | null;
}

function useActiveCollabDocument(): ActiveCollabDocument {
	return useSyncExternalStore(
		subscribeActiveCollabDocument,
		getActiveCollabDocument,
	);
}

/** The opened document's provider and Y.Doc: none while it is still being opened. */
function bindingsOf(active: ActiveCollabDocument) {
	if (active === null || active === "opening")
		return { provider: null, doc: null };
	return { provider: active.provider, doc: active.doc };
}

function collabOf(
	active: ActiveCollabDocument,
	status: CollabStatus | null,
): CollabStatus | "opening" | null {
	return active === "opening" ? "opening" : status;
}

/** The conflict copy to announce, from the active live document or an edit made offline. */
export function useWebConflictCopy(): ConflictCopy {
	const { doc } = bindingsOf(useActiveCollabDocument());
	return resolveConflictCopy(
		useConflictCopy(doc),
		useOfflineConflictCopy(),
		offlineConflictCopyKind(),
	);
}

function problemOf(
	state: SyncPillState,
	{ copy, unsent }: { copy: ConflictCopy; unsent: number | null },
	{ isOffline, locale }: WebSyncInputs,
): WebSyncProblem | null {
	if (!isSyncProblem(state)) return null;
	const label = syncProblemLabel(state, unsent);
	const description = syncProblemDescription(state, isOffline, copy.message);
	return {
		kind: state,
		label: translate(locale, label, { count: String(unsent) }),
		description: translate(locale, description, { file: String(copy.path) }),
	};
}

/** The web's sync state: the active note's live document and the vault's loads. */
export function useWebSyncState(inputs: WebSyncInputs): WebSyncState {
	const active = useActiveCollabDocument();
	const status = useCollabStatus(bindingsOf(active).provider);
	const copy = useWebConflictCopy();
	const unsent = useUnsentChanges();
	const state = resolveSyncPillState({
		collab: collabOf(active, status),
		conflict: copy.path !== undefined,
		offline: inputs.isOffline,
		reloading: inputs.isReloading,
		unsent,
	});
	return { state, problem: problemOf(state, { copy, unsent }, inputs) };
}
