import { trackEvent } from "../telemetry";

/** Product analytics of accounts (TOL-634). No names, addresses or ids. */
export function trackVaultRenamed(): void {
	trackEvent("vault_renamed");
}

export function trackVaultExportStarted(): void {
	trackEvent("vault_export_started");
}

export function trackLoggedOut(): void {
	trackEvent("account_logged_out");
}

/** The app said something about the plan: a trial's last days, a failed payment, an ended one (TOL-640). */
export function trackSubscriptionNotice(shown: {
	kind: "trial" | "failed" | "ended" | "member";
}): void {
	trackEvent("subscription_notice_shown", shown);
}

/** The session ended while somebody worked in the page (TOL-639). */
export function trackSessionEnded(): void {
	trackEvent("session_ended");
}

/** They logged in again, and the page went on with so many notes' changes. */
export function trackSessionResumed(sent: { changes: number }): void {
	trackEvent("session_resumed", sent);
}
