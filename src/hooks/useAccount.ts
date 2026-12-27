import { useSyncExternalStore } from "react";
import {
	type AccountState,
	getAccount,
	subscribeAccount,
} from "../lib/account/accountStore";

/** Who uses this page, with their vault and plan. */
export function useAccount(): AccountState {
	return useSyncExternalStore(subscribeAccount, getAccount);
}

/** The front knows this person, and that they have no vault of their own to go to. */
export function useHasNoVault(): boolean {
	const { status, account } = useAccount();
	return status === "ready" && account !== null && !account.vault;
}
