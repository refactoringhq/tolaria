import { useSyncExternalStore } from "react";
import {
	type AccountState,
	getAccount,
	hasNoVault,
	subscribeAccount,
} from "../lib/account/accountStore";

/** Who uses this page, with their vault and plan. */
export function useAccount(): AccountState {
	return useSyncExternalStore(subscribeAccount, getAccount);
}

/** The person has no vault of their own to go to. */
export function useHasNoVault(): boolean {
	return useSyncExternalStore(subscribeAccount, hasNoVault);
}
