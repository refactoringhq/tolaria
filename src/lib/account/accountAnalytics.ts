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
