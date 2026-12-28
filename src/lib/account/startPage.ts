import { openPage } from "./accountPages";
import type { Account } from "./accountTypes";

/**
 * `/` shows the person's own vault, so people without one don't belong there. The front leads
 * them on when it is asked for the page, but a browser that has the app already opens it without
 * asking: then the page itself does the same, once it knows who is here (TOL-641).
 */
export function belongsHere({ user, vault }: Account): boolean {
	return user === null || vault !== null || window.location.pathname !== "/";
}

/** Leads on to what was shared with the person, or else to a vault of their own. */
export function goToStart({ shared }: Account): void {
	openPage(shared > 0 ? "/shared" : "/onboarding");
}
