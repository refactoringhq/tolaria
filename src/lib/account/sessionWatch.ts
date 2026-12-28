import { isLoggedOut, refreshAccount } from "./accountStore";
import { askNothing, onReturn } from "./freshness";
import { hasAccounts } from "./hostedFront";
import { isStillTheirs } from "./pagePerson";

/** Where the page after logging in says that somebody did (`docs/web/hosted-api.md`). */
const SESSION_CHANNEL = "tolaria-session";
const LOOK_AGAIN_MS = 30_000;

/** Leaves a page that isn't its person's anymore, and asks whether a session that ended is back. */
function look(): void {
	if (isStillTheirs() && isLoggedOut()) void refreshAccount();
}

/** Reaches a hidden page, too, which then sends its changes before anybody comes back to it. */
function onLogIn(listener: () => void): () => void {
	if (typeof BroadcastChannel === "undefined") return askNothing();
	const channel = new BroadcastChannel(SESSION_CHANNEL);
	channel.addEventListener("message", listener);
	return () => channel.close();
}

/**
 * Watches who is logged in while this page is open (TOL-639): in the tab where somebody logs in
 * or out, when the person comes back to this one, and now and then while they look at it.
 * Answers how to stop.
 */
export function watchSession(): () => void {
	if (!hasAccounts()) return askNothing();
	const timer = window.setInterval(() => {
		if (document.visibilityState === "visible") look();
	}, LOOK_AGAIN_MS);
	const stops = [onLogIn(look), onReturn(look)];
	return () => {
		window.clearInterval(timer);
		for (const stop of stops) stop();
	};
}
