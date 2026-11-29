import { entriesCacheKey } from '../../../packages/collab-client/src/entriesCache'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import type { OfflineEdit } from './offlineEdits'

/** Where the offline outbox survives a reload: IndexedDB on the web, one record per vault. */
export interface OfflineEditStorage {
  load(): Promise<OfflineEdit[]>
  save(edits: OfflineEdit[]): Promise<void>
  clear(): Promise<void>
}

const DB_NAME = 'tolaria-offline-edits'
const STORE_NAME = 'outbox'

/** The page's vault, as the entries snapshot keys it: a shared vault keeps its own outbox. */
function vaultKey(): string {
  return entriesCacheKey(remoteVaultConfig()?.baseUrl ?? '')
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 1)
  request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains(STORE_NAME)) request.result.createObjectStore(STORE_NAME)
  }
  return requestResult(request)
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase()
  try {
    return await requestResult(run(db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)))
  } finally {
    db.close()
  }
}

/** The outbox in IndexedDB. Without IndexedDB nothing is stored, and the edits stay in memory. */
export function indexedDbOfflineEditStorage(): OfflineEditStorage {
  const available = () => typeof indexedDB !== 'undefined'
  return {
    load: async () => (available() ? ((await withStore('readonly', (store) => store.get(vaultKey()))) as OfflineEdit[] | undefined) ?? [] : []),
    save: async (edits) => {
      if (available()) await withStore('readwrite', (store) => store.put(edits, vaultKey()))
    },
    // Every vault's record: called only when the account leaves the browser.
    clear: async () => {
      if (available()) await withStore('readwrite', (store) => store.clear())
    },
  }
}
