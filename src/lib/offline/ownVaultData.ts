import { clearOwnVaultCache } from "../../../packages/collab-client/src/entriesCache";
import { deleteAccountCaches } from "./offlineCachePolicy";
import { deleteOutboxOfOwnVault } from "./offlineEditDatabase";

/**
 * Takes an account's own vault, which is gone, out of this browser (TOL-676): its list, the
 * opened notes and what hadn't been sent. Everything of the own vault is kept under the
 * account, so whatever stayed would be taken for the next vault's. The service worker calls it,
 * too. It fails when the unsent changes could not be deleted.
 */
export async function forgetOwnVault(
	account: string,
	caches?: CacheStorage,
): Promise<void> {
	await Promise.all([
		deleteOutboxOfOwnVault(account),
		// Where the caches can't be reached, nothing reads them either.
		caches && deleteAccountCaches(caches).catch(() => {}),
	]);
	// Last, with the record of which vault it was: what failed is done again at the next start.
	await clearOwnVaultCache(account);
}
