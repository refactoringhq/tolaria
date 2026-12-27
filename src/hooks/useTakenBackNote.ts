import { useEffect } from "react";
import { refreshSharing } from "../lib/sharing/sharingStore";
import { isTakenBack } from "../lib/sharing/vaultAccess";
import { requestVaultEntriesReload } from "../lib/vaultEntriesStale";
import { useVaultAccess } from "./useVaultAccess";

/**
 * Closes the open note when its owner stops sharing it with someone who keeps others of the
 * vault (TOL-637): the page then says that it is gone, and it leaves the list. When nothing is
 * left to them, `AccessRevokedDialog` says so for the vault as a whole.
 */
export function useTakenBackNote(
	path: string | null,
	closeNote: () => void,
): void {
	const access = useVaultAccess();
	const takenBack = path !== null && isTakenBack(access, path);
	useEffect(() => {
		if (!takenBack) return;
		closeNote();
		requestVaultEntriesReload();
		void refreshSharing();
	}, [takenBack, closeNote]);
}
