import { parseWebRoute } from "../../utils/webRoute";
import type { ShareScopeKind } from "./sharingAnalytics";

/** Whoever has just accepted an invitation arrives with `welcome=1` in the address (TOL-638). */

const WELCOME = "welcome";

/** Undefined until the address has been read. */
let accepted: ShareScopeKind | null | undefined;

/** Takes the mark off the address, so that a reload or a copied address doesn't greet again. */
function takeWelcome(): ShareScopeKind | null {
	const url = new URL(window.location.href);
	if (!url.searchParams.has(WELCOME)) return null;
	url.searchParams.delete(WELCOME);
	window.history.replaceState(window.history.state, "", url);
	return parseWebRoute(url.search).note === null ? "vault" : "note";
}

/**
 * What the invitation was for that opened this page, or null on any other visit. The answer stays
 * the same until the page is left.
 */
export function acceptedInvitation(): ShareScopeKind | null {
	if (accepted === undefined) accepted = takeWelcome();
	return accepted;
}

/** Tests only. */
export function resetAcceptedInvitationForTests(): void {
	accepted = undefined;
}
