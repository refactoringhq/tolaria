import { VAULT_ZIP } from "./accountApi";
import { getAccount, refreshAccount } from "./accountStore";
import { isStillTheirs } from "./pagePerson";

/**
 * Saves the own vault as a .zip. The front answers someone without a session with its log-in
 * page, which would be saved in the zip's place, so the session is checked first. Answers
 * whether the download started.
 */
export async function downloadVaultZip(): Promise<boolean> {
	await refreshAccount();
	if (getAccount().status !== "ready" || !isStillTheirs()) return false;
	const link = document.createElement("a");
	link.href = VAULT_ZIP;
	link.download = "";
	link.click();
	return true;
}
