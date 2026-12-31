import { useEffect, useMemo } from "react";
import { useSharing } from "../../hooks/useSharing";
import type { AppLocale, TranslationKey } from "../../lib/i18n";
import { currentSharedVaultId } from "../../lib/sharing/sharedVaultLocation";
import {
	refreshSharing,
	type SharingState,
} from "../../lib/sharing/sharingStore";
import type { VaultEntry } from "../../types";
import { matchingRows } from "../note-list/matchingRows";
import { type SharedRow, sharedRowsOf } from "./sharedRows";

interface SharedRowsInputs {
	entries: readonly VaultEntry[];
	/** What to look for, in lower case. */
	query: string;
	locale: AppLocale;
}

/** What the list says instead of rows; nothing while the answer is on its way. */
function emptyKey(
	{ status, incoming }: SharingState,
	query: string,
): TranslationKey | null {
	if (status === "unknown") return null;
	if (status === "unavailable") return "sharedNotes.failed";
	const nothing = incoming.length === 0 && !query;
	return nothing ? "sharing.sharedWithMe.empty" : "noteList.empty.noMatching";
}

/** Everything others share with this person, asked for as soon as the list is on screen. */
export function useSharedRows({ entries, query, locale }: SharedRowsInputs): {
	rows: SharedRow[];
	empty: TranslationKey | null;
} {
	const sharing = useSharing();
	const { incoming } = sharing;
	useEffect(() => {
		void refreshSharing();
	}, []);
	const all = useMemo(
		() =>
			sharedRowsOf({
				shares: incoming,
				entries,
				vaultId: currentSharedVaultId(),
				locale,
			}),
		[incoming, entries, locale],
	);
	const rows = matchingRows(all, query);
	return { rows, empty: rows.length === 0 ? emptyKey(sharing, query) : null };
}
