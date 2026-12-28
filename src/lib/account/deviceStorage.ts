import {
	APP_STORAGE_KEYS as KEYS,
	LEGACY_APP_STORAGE_KEYS as LEGACY,
} from "../../constants/appStorage";
import { deleteOutboxOf } from "../offline/offlineEditDatabase";
import { accountCookie } from "./accountCookie";
import { rememberedOwner } from "./accountMemory";
import { deviceOwner, NOBODY } from "./pagePerson";

/**
 * Whose things this browser remembers (TOL-646). Cached notes and unsent changes carry their
 * owner's name. Settings, the last open note and chats with the AI don't, so they are deleted
 * as soon as somebody else uses the app here.
 */

/** How the app looks on this device, whoever uses it. Everything else belongs to a person. */
const OF_THE_DEVICE = new Set<string>([
	KEYS.theme,
	LEGACY.theme,
	KEYS.zoom,
	LEGACY.zoom,
	KEYS.viewMode,
	LEGACY.viewMode,
	KEYS.layoutPanels,
	LEGACY.layoutPanels,
	KEYS.rightPanelCollapsed,
	KEYS.configMigrationFlag,
	LEGACY.configMigrationFlag,
	KEYS.legacyMigrationFlag,
	KEYS.deviceOwner,
]);

function isPersonal(key: string): boolean {
	return /^(?:tolaria|laputa)/.test(key) && !OF_THE_DEVICE.has(key);
}

/** Forgets what the app remembers of a person: their last notes, views, chats and names. */
export function forgetPersonalSettings(): void {
	try {
		for (const key of Object.keys(localStorage).filter(isPersonal))
			localStorage.removeItem(key);
	} catch {
		// Without storage there is nothing to forget.
	}
}

/** Who uses this browser, where the cookie says so; null while nobody can tell. */
export function currentOwner(): string | null {
	return accountCookie() && deviceOwner();
}

function lastOwner(): string | null {
	try {
		return localStorage.getItem(KEYS.deviceOwner) ?? rememberedOwner();
	} catch {
		return null;
	}
}

function noteOwner(owner: string): void {
	try {
		localStorage.setItem(KEYS.deviceOwner, owner);
	} catch {
		// Without storage nothing was remembered either.
	}
}

/** Called before the page reads anything it remembers: what isn't known to be this person's goes. */
export function claimDevice(): void {
	const now = currentOwner();
	if (!now) return;
	const last = lastOwner();
	noteOwner(now);
	if (now === last) return;
	forgetPersonalSettings();
	// They logged out, on whichever page: what they hadn't sent goes, too.
	if (now === NOBODY && last)
		deleteOutboxOf(last).catch((error: unknown) => {
			console.warn("[account] Unsent changes could not be deleted:", error);
		});
}
