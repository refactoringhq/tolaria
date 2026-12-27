import { APP_STORAGE_KEYS } from "../../constants/appStorage";
import { accountCookie } from "./accountCookie";
import { accountOf, vaultDescriptionOf } from "./accountGuards";
import type { Account, VaultDescription } from "./accountTypes";

/**
 * The names this browser showed last (TOL-634), so a page has them before the front answers.
 * They belong to one account: once the browser has another one, or none, they are dropped.
 */
interface Memory {
	account: unknown;
	/** By the path the vault is opened under; "/" for a server without accounts. */
	vaults: Record<string, unknown>;
}

const KEY = APP_STORAGE_KEYS.hostedAccount;

function belongsHere(memory: Memory): boolean {
	const now = accountCookie();
	const then = accountOf(memory.account)?.user?.id;
	return now === null || then === undefined || now === then;
}

function read(): Memory {
	const empty: Memory = { account: null, vaults: {} };
	try {
		const stored = JSON.parse(localStorage.getItem(KEY) ?? "null") as Memory;
		return stored && belongsHere(stored) ? { ...empty, ...stored } : empty;
	} catch {
		return empty;
	}
}

function write(memory: Memory): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(memory));
	} catch {
		// Without storage a page shows the names once the front answered.
	}
}

export function rememberedAccount(): Account | null {
	return accountOf(read().account);
}

export function rememberAccount(account: Account): void {
	write({ ...read(), account });
}

export function rememberedVault(path: string): VaultDescription | null {
	return vaultDescriptionOf(new Map(Object.entries(read().vaults)).get(path));
}

export function rememberVault(path: string, vault: VaultDescription): void {
	const memory = read();
	const { name, owner } = vault;
	write({
		...memory,
		vaults: { ...memory.vaults, [path]: { vault: { name }, owner } },
	});
}

export function forgetAccount(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Nothing was stored then.
	}
}
