import { useSyncExternalStore } from "react";
import { isRemoteBrowserShell } from "../components/web-chrome/syncPillState";
import type { OwnVault, VaultDescription } from "../lib/account/accountTypes";
import { askNothing } from "../lib/account/freshness";
import {
	getVaultDescription,
	subscribeVaultDescription,
} from "../lib/account/vaultDescription";
import { type AppLocale, translate } from "../lib/i18n";
import { showsOthersVault } from "../lib/sharing/sharedVaultLocation";
import { useAccount } from "./useAccount";

/**
 * The vault this page is open on, as its owner named it; null until that is known. The account
 * names the own vault, so its server is asked only where the account can't say.
 */
export function useCurrentVault(): VaultDescription | null {
	const { status, account } = useAccount();
	const own = showsOthersVault() ? null : (account?.vault ?? null);
	const asks = !own && status !== "unknown";
	const description = useSyncExternalStore(
		asks ? subscribeVaultDescription : askNothing,
		getVaultDescription,
	);
	return own ? { name: own.name, owner: null } : description;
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
