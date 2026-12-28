import { keysOfAccount } from "../../../packages/collab-client/src/entriesCache";

/**
 * The database behind the offline outbox. A record's key starts with the account whose page
 * kept it (TOL-646) and its vault. The service worker uses the database, too, and has no page
 * to ask, so every account is named by the caller.
 */

const DB_NAME = "tolaria-offline-edits";
const STORE_NAME = "outbox";

/** False when nothing survives the page: edits then stay in memory. */
export function hasOutbox(): boolean {
	return typeof indexedDB !== "undefined";
}

export function requestResult<T>(request: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

function openDatabase(): Promise<IDBDatabase> {
	const request = indexedDB.open(DB_NAME, 2);
	request.onupgradeneeded = () => {
		const { result: db } = request;
		// Version 1 kept a vault's whole outbox in one record; it never reached a release.
		if (db.objectStoreNames.contains(STORE_NAME))
			db.deleteObjectStore(STORE_NAME);
		db.createObjectStore(STORE_NAME);
	};
	return requestResult(request);
}

/** Uses the outbox in a transaction of its own. */
export async function withOutbox<T>(
	mode: IDBTransactionMode,
	work: (outbox: IDBObjectStore) => Promise<T>,
): Promise<T> {
	const db = await openDatabase();
	const outbox = db.transaction(STORE_NAME, mode).objectStore(STORE_NAME);
	return work(outbox).finally(() => db.close());
}

/** What one account kept in this browser, of every vault; null where there are no accounts. */
export function editsOf(account: string | null): IDBKeyRange {
	return IDBKeyRange.bound(...keysOfAccount(account));
}

/** Gives up what one account hadn't sent, in every vault. */
export async function deleteOutboxOf(account: string | null): Promise<void> {
	if (!hasOutbox()) return;
	await withOutbox("readwrite", (outbox) =>
		requestResult(outbox.delete(editsOf(account))),
	);
}
