import { clearOfflineData } from "../offline/offlineMode";
import { trackLoggedOut } from "./accountAnalytics";
import { endSession } from "./accountApi";
import { openPage } from "./accountPages";
import { leaveAccount } from "./accountStore";

/**
 * Logs the person out of this browser. Their notes leave it too, unsent changes included, so
 * the caller warns about those first. If the front can't end the session, nothing changes.
 */
export async function logOut(): Promise<void> {
	await endSession();
	trackLoggedOut();
	leaveAccount();
	await clearOfflineData().catch((error: unknown) => {
		console.warn("[account] Some offline notes could not be deleted:", error);
	});
	openPage("/login");
}
