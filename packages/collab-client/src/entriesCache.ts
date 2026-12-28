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

/** A vault as one page sees it: where it is served, and whose page that is. */
export interface CachedVault {
	baseUrl: string;
	/** Only this account's pages read what is kept (TOL-646); null where there are no accounts. */
	account?: string | null;
}

function keyPrefix(account: string | null | undefined): string {
	return account ? `account:${account}${SEPARATOR}` : "";
}

/**
 * The cache key of a vault: the page's own vault at the origin keeps the key it always had, a
 * vault under a path prefix (`/vaults/<id>`) gets one of its own. Where people have accounts,
 * the key starts with the account's id.
 */
export function entriesCacheKey({ baseUrl, account }: CachedVault): string {
	const path = baseUrl ? new URL(baseUrl, "http://localhost").pathname : "/";
	const vault =
		path === "/" ? DEFAULT_CACHE_KEY : `${DEFAULT_CACHE_KEY}:${path}`;
	return `${keyPrefix(account)}${vault}`;
}

/** Everything one account keeps lies between these two keys, whichever vault it is from. */
export function keysOfAccount(
	account: string | null,
): [first: string, last: string] {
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

/**
 * Reads the cached entries from IndexedDB. Returns null when the cache is empty
 * or unavailable.
 */
export async function readCache(
	key: string = DEFAULT_CACHE_KEY,
): Promise<CachedEntries | null> {
	const db = await openDB();
	if (!db) return null;

	try {
		return await new Promise<CachedEntries | null>((resolve, reject) => {
			const tx = db.transaction(STORE_NAME, "readonly");
			const store = tx.objectStore(STORE_NAME);
			const request = store.get(key);

			request.onerror = () => reject(request.error);
			request.onsuccess = () => {
				const data = request.result as CachedEntries | undefined;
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
	key: string = DEFAULT_CACHE_KEY,
): Promise<void> {
	const snapshot: CachedEntries = { head, entries, cachedAt: Date.now() };
	return changeCache((store) => {
		store.put(snapshot, key);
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
export function clearOtherCaches(account: string): Promise<void> {
	const [first, last] = keysOfAccount(account);
	return changeCache((store) => {
		store.delete(IDBKeyRange.upperBound(first, true));
		store.delete(IDBKeyRange.lowerBound(last, true));
	});
}
