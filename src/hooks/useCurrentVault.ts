import { useSyncExternalStore } from "react";
import { isRemoteBrowserShell } from "../components/web-chrome/syncPillState";
import type {
	Account,
	OwnVault,
	ReadOnlyVault,
	VaultDescription,
} from "../lib/account/accountTypes";
import { askNothing } from "../lib/account/freshness";
import {
	getVaultDescription,
	subscribeVaultDescription,
} from "../lib/account/vaultDescription";
import { type AppLocale, translate } from "../lib/i18n";
import { showsOthersVault } from "../lib/sharing/sharedVaultLocation";
import { useAccount } from "./useAccount";
import { useSharedNotesReader } from "./useSharedNotesView";

/** The own vault, as its owner's account names it. */
function ownVaultOf({ vault, billing }: Account): VaultDescription | null {
	if (!vault) return null;
	const { name, historyMonths } = vault;
	const readOnly = billing?.readOnly ? { until: billing.deleteAfter } : null;
	return { name, owner: null, readOnly, historyMonths };
}

/**
 * The vault this page is open on, as its owner named it; null until that is known. The account
 * names the own vault, so its server is asked only where the account can't say.
 */
export function useCurrentVault(): VaultDescription | null {
	const { status, account } = useAccount();
	const own = account && !showsOthersVault() ? ownVaultOf(account) : null;
	const asks = !own && status !== "unknown";
	const description = useSyncExternalStore(
		asks ? subscribeVaultDescription : askNothing,
		getVaultDescription,
	);
	return own ?? description;
}

/** A vault that can only be read, since its owner's subscription has ended. */
export interface EndedVault extends VaultDescription {
	readOnly: ReadOnlyVault;
}

/**
 * Set while the vault on this page has ended (TOL-640), the own one or a shared one. Whoever was
 * given single notes learns nothing about the vault around them: their note just can't be edited.
 */
export function useEndedVault(): EndedVault | null {
	const vault = useCurrentVault();
	const reader = useSharedNotesReader();
	if (reader || !vault?.readOnly) return null;
	return { ...vault, readOnly: vault.readOnly };
}

/** The person's own vault, while it is what this page shows and they are logged in. */
export function useOwnVault(): OwnVault | null {
	const { status, account } = useAccount();
	if (status !== "ready" || showsOthersVault()) return null;
	return account?.vault ?? null;
}

/**
 * What to call the vault stored under `label`. In a browser that label is a placeholder, so the
 * vault's own name takes its place; on the desktop it is the name the user gave the folder.
 */
export function useShownVaultLabel(label: string, locale: AppLocale): string {
	const vault = useCurrentVault();
	if (!isRemoteBrowserShell()) return label;
	return vault?.name ?? translate(locale, "status.vault.default");
}
