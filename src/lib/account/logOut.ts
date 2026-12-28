import { clearOfflineData } from "../offline/offlineMode";
import { trackLoggedOut } from "./accountAnalytics";
import { endSession } from "./accountApi";
import { openPage } from "./accountPages";
import { leaveAccount } from "./accountStore";
import { forgetPersonalSettings } from "./deviceStorage";
import { abandonPage, isStillTheirs } from "./pagePerson";

/**
 * Logs the person out of this browser. Their notes leave it too, unsent changes included, so
 * the caller warns about those first. If the front can't end the session, nothing changes.
 */
export async function logOut(): Promise<void> {
	// Whoever logged in meanwhile keeps their session.
	if (!isStillTheirs()) return;
	// The page's requests stop first: a refused one would lead away before the notes are gone.
	const stay = abandonPage();
	await endSession().catch((error: unknown) => {
		stay();
		throw error;
	});
	trackLoggedOut();
	leaveAccount();
	forgetPersonalSettings();
	await clearOfflineData().catch((error: unknown) => {
		console.warn("[account] Some offline notes could not be deleted:", error);
	});
	openPage("/login");
}
