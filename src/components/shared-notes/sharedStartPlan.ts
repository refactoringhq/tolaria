import { openLogIn } from "../../lib/account/accountPages";
import { isLoggedOut, refreshAccount } from "../../lib/account/accountStore";
import { isStillTheirs } from "../../lib/account/pagePerson";
import { setSharedListOpen } from "../../lib/sharing/sharedList";
import { sharedVaultHref } from "../../lib/sharing/sharedVaultLocation";
import {
	type IncomingShare,
	listIncomingShares,
} from "../../lib/sharing/sharesApi";
import { isWholeVault } from "./sharedRows";

/** Why the page has nothing to open; `leaving` while the browser is on its way elsewhere. */
export type SharedStartState = "leaving" | "empty" | "failed";

/** A single note before a whole vault: only next to a note is everything that was shared listed. */
function firstOf(shares: readonly IncomingShare[]): IncomingShare | undefined {
	return shares.find((share) => !isWholeVault(share)) ?? shares.at(0);
}

function addressOf(share: IncomingShare): string {
	return sharedVaultHref(
		share.vaultId,
		isWholeVault(share) ? null : share.scope,
	);
}

/** Only someone who isn't logged in goes to log in; a server in trouble would send them back. */
async function afterFailure(): Promise<SharedStartState> {
	await refreshAccount();
	if (!isStillTheirs()) return "leaving";
	if (!isLoggedOut()) return "failed";
	openLogIn();
	return "leaving";
}

/** Goes on to the first thing others share with this person (`/shared`, TOL-637). */
export async function openSharedStart(): Promise<SharedStartState> {
	const shares = await listIncomingShares().catch(() => null);
	if (!shares) return afterFailure();
	const first = firstOf(shares);
	if (!first) {
		await refreshAccount();
		return "empty";
	}
	setSharedListOpen(true);
	// The origin in front keeps the reader on this site whatever the answer contained.
	window.location.replace(`${window.location.origin}${addressOf(first)}`);
	return "leaving";
}
