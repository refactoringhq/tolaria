import { APP_STORAGE_KEYS } from "../../constants/appStorage";
import { accountCookie } from "./accountCookie";
import { accountOf, vaultDescriptionOf } from "./accountGuards";
import type { Account, VaultDescription } from "./accountTypes";

/**
 * What this browser showed last (TOL-634), so a page has it before the front answers: names, and
 * whose vaults the person knows only single notes of (TOL-637). It belongs to one account: once
 * the browser has another one, or none, it is dropped.
 */
interface Memory {
	account: unknown;
	/** By the path the vault is opened under; "/" for a server without accounts. */
	vaults: Record<string, unknown>;
	/** By the same path: whether only single notes of the vault were shared with the person. */
	guests: Record<string, unknown>;
}

const KEY = APP_STORAGE_KEYS.hostedAccount;

function belongsHere(memory: Memory): boolean {
	const now = accountCookie();
	const then = accountOf(memory.account)?.user?.id;
	return now === null || then === undefined || now === then;
}

function stored(): Memory | null {
	try {
		return JSON.parse(localStorage.getItem(KEY) ?? "null") as Memory | null;
	} catch {
		return null;
	}
}

function read(): Memory {
	const empty: Memory = { account: null, vaults: {}, guests: {} };
	const memory = stored();
	return memory && belongsHere(memory) ? { ...empty, ...memory } : empty;
}

/** Whose names lie here, whoever uses the browser now; null when nobody's do. */
export function rememberedOwner(): string | null {
	return accountOf(stored()?.account)?.user?.id ?? null;
}

function write(memory: Memory): void {
	try {
		localStorage.setItem(KEY, JSON.stringify(memory));
	} catch {
		// Better nothing than something outdated: a page shows the names once the front answered.
		forgetAccount();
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
	const { name, ...rest } = vault;
	write({
		...memory,
		vaults: { ...memory.vaults, [path]: { vault: { name }, ...rest } },
	});
}

/** Whether only single notes of the vault at `path` were shared; null when that isn't known. */
export function rememberedGuest(path: string): boolean | null {
	const guest = new Map(Object.entries(read().guests)).get(path);
	return typeof guest === "boolean" ? guest : null;
}

export function rememberGuest(path: string, guest: boolean): void {
	const memory = read();
	write({ ...memory, guests: { ...memory.guests, [path]: guest } });
}

export function forgetAccount(): void {
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Nothing was stored then.
	}
}
