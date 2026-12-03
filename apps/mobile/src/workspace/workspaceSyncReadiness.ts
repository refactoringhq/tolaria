import type { VaultSyncState } from "./syncLedgerModel";

export function linkedFolderSyncBlocked(
	blocked: boolean,
	status: VaultSyncState,
) {
	return blocked || status === "failed" || status === "saveFailed";
}
