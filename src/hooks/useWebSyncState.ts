import { useSyncExternalStore } from "react";
import type { CollabStatus } from "../../packages/collab-client/src/collabProvider";
import {
	type ConflictCopy,
	resolveConflictCopy,
	resolveSyncPillState,
	type SyncPillState,
	syncPillDescription,
	syncPillLabel,
} from "../components/web-chrome/syncPillState";
import {
	type ActiveCollabDocument,
	getActiveCollabDocument,
	subscribeActiveCollabDocument,
} from "../lib/activeCollabDocument";
import { type AppLocale, translate } from "../lib/i18n";
import { offlineConflictCopyKind } from "../lib/offline/offlineEditReplay";
import { useCollabStatus, useConflictCopy } from "./useCollabSyncState";
import { useOfflineConflictCopy } from "./useWebOffline";

export interface WebSyncInputs {
	/** The browser has no network. */
	isOffline: boolean;
	/** The vault's notes are being loaded or reloaded in the background. */
	isReloading: boolean;
	locale: AppLocale;
}

export interface WebSyncState {
	state: SyncPillState;
	label: string;
	/** The state in a sentence. */
	description: string;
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

/** The web's sync state: the active note's live document and the vault's loads. */
export function useWebSyncState({
	isOffline,
	isReloading,
	locale,
}: WebSyncInputs): WebSyncState {
	const active = useActiveCollabDocument();
	const status = useCollabStatus(bindingsOf(active).provider);
	const copy = useWebConflictCopy();
	const state = resolveSyncPillState({
		collab: collabOf(active, status),
		conflict: copy.path !== undefined,
		offline: isOffline,
		reloading: isReloading,
	});
	const description = syncPillDescription(state, isOffline, copy.message);
	return {
		state,
		label: translate(locale, syncPillLabel(state)),
		description: translate(locale, description, { file: String(copy.path) }),
	};
}
