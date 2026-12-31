import { useSyncExternalStore } from "react";
import { publicName, shownName } from "../lib/account/accountNames";
import type { AccountUser, NamedPerson } from "../lib/account/accountTypes";
import { askNothing } from "../lib/account/freshness";
import {
	keepsDeletedNotes,
	subscribeDeletedNotesSupport,
} from "../lib/deletedNotes/deletedNotesSupport";
import {
	type DeletionPeople,
	folderDeletionText,
} from "../lib/deletedNotes/deletedNotesText";
import type { AppLocale } from "../lib/i18n";
import { showsOthersVault } from "../lib/sharing/sharedVaultLocation";
import { useAccount } from "./useAccount";
import { useCurrentVault } from "./useCurrentVault";
import { useCanChangeVault } from "./useVaultAccess";

/** True where deleted notes can be brought back, for people who may change the whole vault. */
export function useDeletedNotesOffered(): boolean {
	const mayChange = useCanChangeVault();
	const kept = useSyncExternalStore(
		mayChange ? subscribeDeletedNotesSupport : askNothing,
		keepsDeletedNotes,
	);
	return mayChange && kept;
}

/** What the question before deleting a folder says; undefined where its notes don't come back. */
export function useFolderDeletionHint(locale: AppLocale): string | undefined {
	const offered = useDeletedNotesOffered();
	const months = useCurrentVault()?.historyMonths ?? null;
	return offered ? folderDeletionText({ months, locale }) : undefined;
}

/** The owner of a shared vault as this person calls them; null until they are known. */
function sharedVaultOwner(
	owner: NamedPerson | null,
	user: AccountUser | null,
): DeletionPeople["owner"] {
	if (!owner) return null;
	return owner.userId === user?.id ? "me" : { name: shownName(owner) };
}

/** Who "you" is in the list of deleted notes, and whose changes carry no name there. */
export function useDeletionPeople(): DeletionPeople {
	const user = useAccount().account?.user ?? null;
	const vault = useCurrentVault();
	return {
		me: publicName(user),
		owner: showsOthersVault()
			? sharedVaultOwner(vault?.owner ?? null, user)
			: user && "me",
	};
}
