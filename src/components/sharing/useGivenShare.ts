import { useSharing } from "../../hooks/useSharing";
import { currentSharedVaultId } from "../../lib/sharing/sharedVaultLocation";
import type { IncomingShare } from "../../lib/sharing/sharesApi";

/**
 * How this page's vault, or one note of it, was given to the person: what they can give up again.
 * Null for what is their own, and for what they have through something else.
 */
export function useGivenShare(scope: string): IncomingShare | null {
	const { incoming } = useSharing();
	const vaultId = currentSharedVaultId();
	return (
		incoming.find(
			(share) => share.vaultId === vaultId && share.scope === scope,
		) ?? null
	);
}
