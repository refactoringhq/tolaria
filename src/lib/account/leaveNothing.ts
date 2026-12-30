import { clearOfflineData } from "../offline/offlineMode";
import { forgetPersonalSettings } from "./deviceStorage";
import { inTime } from "./patience";

/**
 * Takes everything of the page's person out of this browser, unsent changes included, because
 * they have logged out: here, or from another browser (TOL-677). What can't be deleted now is
 * tried again when the app opens next.
 */
export async function leaveNothingBehind(): Promise<void> {
	forgetPersonalSettings();
	await inTime(clearOfflineData(), undefined).catch((error: unknown) => {
		console.warn("[account] Some offline notes could not be deleted:", error);
	});
}
