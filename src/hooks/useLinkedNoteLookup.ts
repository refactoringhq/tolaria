import { useCallback } from "react";
import { type AppLocale, translate } from "../lib/i18n";
import { missingNoteMessage } from "../lib/missingNotes";
import { isWebDisconnected } from "../lib/offline/offlineMode";
import { getSharedNotesReader } from "../lib/sharing/sharedNotesReader";
import type { ToastContent } from "../lib/toastContent";
import type { VaultEntry } from "../types";
import { notePathFilename } from "../utils/notePathIdentity";
import { findRouteEntry } from "../utils/webRoute";

interface LinkedNoteLookupOptions {
	locale: AppLocale;
	reloadVault: () => Promise<VaultEntry[]>;
	setToastMessage: (message: ToastContent | null) => void;
	vaultPath: string;
}

export type LinkedNoteLookup = (notePath: string) => Promise<VaultEntry | null>;

/**
 * Looks for a note that an address names and the list doesn't have (TOL-671). The web starts with
 * the list this browser remembers, which can be older than the note, so the server is asked for
 * today's. A note that isn't there either is said to be missing: null, and no other one opens.
 */
export function useLinkedNoteLookup({
	locale,
	reloadVault,
	setToastMessage,
	vaultPath,
}: LinkedNoteLookupOptions): LinkedNoteLookup {
	return useCallback(
		async (notePath) => {
			// In the place of a single shared note the editor itself says what became of it (TOL-637).
			if (getSharedNotesReader()) return null;
			const entries = isWebDisconnected() ? [] : await reloadVault();
			const entry = findRouteEntry(entries, { notePath, vaultPath });
			if (entry) return entry;
			// An empty list is no answer: then nobody knows whether the note is there.
			const message = entries.length
				? missingNoteMessage(notePathFilename(notePath))
				: { text: translate(locale, "sharedNotes.gone.failed") };
			setToastMessage(message);
			return null;
		},
		[locale, reloadVault, setToastMessage, vaultPath],
	);
}
