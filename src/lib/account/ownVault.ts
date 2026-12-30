import {
	keptVault,
	noteKeptVault,
} from "../../../packages/collab-client/src/entriesCache";
import { forgetOwnVault } from "../offline/ownVaultData";
import { forgetPersonalSettings } from "./deviceStorage";
import { forgetPage, pageAccount } from "./pagePerson";
import { showsOwnVault } from "./startPage";

/**
 * Whether the person's own vault is still the one this browser keeps things of (TOL-676). Its
 * list, opened notes and unsent changes are kept under the account, and settings under no name
 * at all. Once somebody has deleted their vault and started a new one, all that would be taken
 * for the new one's. So every answer of the front about the account comes by here, and what
 * belongs to a vault that is gone goes.
 */

/** Storage that never answers must not hold the page up. */
const PATIENCE_MS = 5_000;

/** The vault this page has taken for the person's own since the front named it. */
let confirmed: string | null | undefined;

interface Change {
	account: string;
	gone: string;
	/** The vault this browser has noted as the one it keeps things of; null when it can't say. */
	kept: string | null;
	vault: string | null;
}

function inTime<T>(answer: Promise<T>, otherwise: T): Promise<T> {
	let timer = 0;
	const late = new Promise<T>((resolve) => {
		timer = window.setTimeout(resolve, PATIENCE_MS, otherwise);
	});
	return Promise.race([answer, late]).finally(() => window.clearTimeout(timer));
}

/** Takes what is kept of a vault that is gone out of this browser. Answers if that worked. */
async function clearAway(change: Change): Promise<boolean> {
	const { account, gone, kept, vault } = change;
	forgetPersonalSettings();
	// Noted first: what can't be cleared away now is still known as the old one's at the next start.
	if (!kept) await noteKeptVault(account, gone);
	await forgetOwnVault(account, window.caches).catch((error: unknown) => {
		console.warn("[account] A deleted vault could not be cleared away:", error);
	});
	const still = await keptVault(account);
	if (still && still !== vault) return false;
	if (vault) await noteKeptVault(account, vault);
	return true;
}

/** Lets go of a vault that is gone. Answers whether this page shows it and has to be left. */
async function letGo(change: Change): Promise<boolean> {
	const { gone, kept, vault } = change;
	const stay = showsOwnVault() ? forgetPage() : null;
	// Once another tab has done it, what is kept since then is the new vault's.
	const done = vault !== null && kept === vault;
	const cleared =
		done ||
		// With nothing noted the page can go: once it has loaded again, it isn't left again.
		(await inTime(clearAway(change), kept === null));
	// Otherwise it still shows what is still here, and the front's next answer tries again.
	confirmed = cleared ? vault : gone;
	if (!cleared) stay?.();
	return cleared && stay !== null;
}

/**
 * Hears from the front which vault is the person's own; `before` is the one the page took for it
 * when it opened. Answers whether the page has to be left, because it shows one that is gone.
 */
export async function settleOwnVault(
	vault: string | null,
	before: string | null,
): Promise<boolean> {
	const account = pageAccount();
	if (!account || confirmed === vault) return false;
	const kept = await inTime(keptVault(account), null);
	const known = [confirmed ?? before, kept];
	const gone = known.find((id) => id !== null && id !== vault);
	if (gone) return letGo({ account, gone, kept, vault });
	confirmed = vault;
	if (vault && !kept) await inTime(noteKeptVault(account, vault), undefined);
	return false;
}

/** Tests only: the page loads again. */
export function resetOwnVaultForTests(): void {
	confirmed = undefined;
}
