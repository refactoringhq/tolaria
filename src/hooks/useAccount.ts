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
