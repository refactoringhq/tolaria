/**
 * IndexedDB cache for vault entries, enabling instant startup from a snapshot
 * while revalidating in the background. Web-only; gracefully unavailable when
 * IndexedDB is blocked or fails.
 */

import type { VaultEntry as ProtocolVaultEntry } from "../../protocol/src/index.ts";

const DB_NAME = "tolaria-entries";
const DB_VERSION = 1;
const STORE_NAME = "entries";
/** The key of the page's own vault; a shared vault (TOL-237) is cached under a key of its own. */
export const DEFAULT_CACHE_KEY = "snapshot";
/** Ends an account's id; no id and no address contains it. */
const SEPARATOR = "\u0001";

/** Under what something is kept in the store. */
type CacheKey = string;
type AccountId = string;

/** A vault as one page sees it: where it is served, and whose page that is. */
export interface CachedVault {
	baseUrl: string;
	/** Only this account's pages read what is kept (TOL-646); null where there are no accounts. */
	account?: AccountId | null;
}

function keyPrefix(account: AccountId | null | undefined): string {
	return account ? `account:${account}${SEPARATOR}` : "";
}

/**
 * The cache key of a vault: the page's own vault at the origin keeps the key it always had, a
 * vault under a path prefix (`/vaults/<id>`) gets one of its own. Where people have accounts,
 * the key starts with the account's id.
 */
export function entriesCacheKey({ baseUrl, account }: CachedVault): CacheKey {
	const path = baseUrl ? new URL(baseUrl, "http://localhost").pathname : "/";
	const vault =
		path === "/" ? DEFAULT_CACHE_KEY : `${DEFAULT_CACHE_KEY}:${path}`;
	return `${keyPrefix(account)}${vault}`;
}

/** Everything one account keeps lies between these two keys, whichever vault it is from. */
export function keysOfAccount(
	account: AccountId | null,
): [first: CacheKey, last: CacheKey] {
	const first = keyPrefix(account) || DEFAULT_CACHE_KEY;
	return [first, `${first}\uffff`];
}

export interface CachedEntries {
	head: string;
	entries: ProtocolVaultEntry[];
	cachedAt: number;
}

/**
 * Opens the IndexedDB database. Returns null when IndexedDB is unavailable
 * (private browsing, blocked by policy, or initialization failed).
 */
async function openDB(): Promise<IDBDatabase | null> {
	if (typeof indexedDB === "undefined") return null;

	try {
		return await new Promise<IDBDatabase>((resolve, reject) => {
			const request = indexedDB.open(DB_NAME, DB_VERSION);

			request.onerror = () => reject(request.error);
			request.onsuccess = () => resolve(request.result);

			request.onupgradeneeded = (event) => {
				const db = (event.target as IDBOpenDBRequest).result;
				if (!db.objectStoreNames.contains(STORE_NAME)) {
					db.createObjectStore(STORE_NAME);
				}
			};
		});
	} catch {
		return null;
	}
}

async function readRecord<T>(key: CacheKey): Promise<T | null> {
	const db = await openDB();
	if (!db) return null;

	try {
		return await new Promise<T | null>((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, "readonly");
			const store = tx.objectStore(STORE_NAME);
			const request = store.get(key);

			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const data = request.result as T | undefined;
				resolve(data ?? null);
			};
		});
	} catch {
		return null;
	} finally {
		db.close();
	}
}

/**
 * Reads the cached entries from IndexedDB. Returns null when the cache is empty
 * or unavailable.
 */
export function readCache(
	key: CacheKey = DEFAULT_CACHE_KEY,
): Promise<CachedEntries | null> {
	return readRecord<CachedEntries>(key);
}

/**
 * Changes the cache in one transaction. Failures are silent: the cache is a performance
 * optimization, not a requirement.
 */
async function changeCache(
	change: (store: IDBObjectStore) => void,
): Promise<void> {
	const db = await openDB();
	if (!db) return;

	try {
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, "readwrite");
			change(tx.objectStore(STORE_NAME));
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
			// A full disk ends the transaction without an error of a request.
			tx.onabort = () => reject(tx.error);
		});
	} catch {
		// Cache failures are silent
	} finally {
		db.close();
	}
}

/** Writes entries and the current HEAD to the cache. */
export function writeCache(
	head: string,
	entries: ProtocolVaultEntry[],
	key: CacheKey = DEFAULT_CACHE_KEY,
): Promise<void> {
	const snapshot: CachedEntries = { head, entries, cachedAt: Date.now() };
	return changeCache((store) => {
		store.put(snapshot, key);
	});
}

/** Where it says which vault the account's own was when this browser kept something of it. */
function ownVaultKey(account: AccountId): CacheKey {
	return `${keyPrefix(account)}vault`;
}

/**
 * The id of the vault this browser keeps things of as the account's own (TOL-676). Everything
 * of the own vault is kept under the account, so this tells whether it is still the same one.
 */
export function keptVault(account: AccountId): Promise<string | null> {
	return readRecord<string>(ownVaultKey(account));
}

export function noteKeptVault(
	account: AccountId,
	vault: string,
): Promise<void> {
	return changeCache((store) => {
		store.put(vault, ownVaultKey(account));
	});
}

/** Clears what is kept of the account's own vault, which is gone. Shared vaults stay. */
export function clearOwnVaultCache(account: AccountId): Promise<void> {
	return changeCache((store) => {
		store.delete(entriesCacheKey({ baseUrl: "", account }));
		store.delete(ownVaultKey(account));
	});
}

/**
 * Clears the cache of every vault. Used when the account leaves or a cache becomes invalid.
 */
export function clearCache(): Promise<void> {
	return changeCache((store) => {
		store.clear();
	});
}

/** Clears what is kept for anybody but `account` (TOL-646). */
export function clearOtherCaches(account: AccountId): Promise<void> {
	const [first, last] = keysOfAccount(account);
	return changeCache((store) => {
		store.delete(IDBKeyRange.upperBound(first, true));
		store.delete(IDBKeyRange.lowerBound(last, true));
	});
}
