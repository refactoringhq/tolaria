import { entriesCacheKey } from '../../../packages/collab-client/src/entriesCache'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import type { OfflineEdit } from './offlineEdits'

/**
 * How a stored record changes: the new record, `null` to delete it, or `undefined` to leave
 * it as it is. It runs inside the storage's transaction, on what is stored right then.
 */
export type OfflineEditChange = (stored: OfflineEdit | undefined) => OfflineEdit | null | undefined

/**
 * Where the offline outbox survives a reload: IndexedDB on the web, one record per note (and
 * per refused edit) of each vault. Every change reads and writes its record in one
 * transaction, so tabs of the same vault never overwrite each other's edits.
 */
export interface OfflineEditStorage {
  /** False when nothing survives the page (no IndexedDB): the memory is then the outbox. */
  readonly durable: boolean
  load(): Promise<OfflineEdit[]>
  /** Applies `change` to the record under `key`; resolves with the record it leaves. */
  update(key: string, change: OfflineEditChange): Promise<OfflineEdit | undefined>
  /** How many edits are stored, of every vault this account has open in this browser. */
  count(): Promise<number>
  clear(): Promise<void>
}

const DB_NAME = 'tolaria-offline-edits'
const STORE_NAME = 'outbox'
// Between the vault's key and the record's own: no vault key or path contains it.
const SEPARATOR = '\u0001'

/** The page's vault, as the entries snapshot keys it: a shared vault keeps its own outbox. */
function vaultPrefix(): string {
  return `${entriesCacheKey(remoteVaultConfig()?.baseUrl ?? '')}${SEPARATOR}`
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DB_NAME, 2)
  request.onupgradeneeded = () => {
    // Version 1 kept a vault's whole outbox in one record; it never reached a release.
    if (request.result.objectStoreNames.contains(STORE_NAME)) request.result.deleteObjectStore(STORE_NAME)
    request.result.createObjectStore(STORE_NAME)
  }
  return requestResult(request)
}

function loadRecords(db: IDBDatabase): Promise<OfflineEdit[]> {
  const prefix = vaultPrefix()
  const range = IDBKeyRange.bound(prefix, `${prefix}￿`)
  return requestResult(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll(range)) as Promise<OfflineEdit[]>
}

function updateRecord(db: IDBDatabase, key: string, change: OfflineEditChange): Promise<OfflineEdit | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const store = transaction.objectStore(STORE_NAME)
    const storedKey = `${vaultPrefix()}${key}`
    let left: OfflineEdit | undefined
    const read = store.get(storedKey)
    read.onsuccess = () => {
      const stored = read.result as OfflineEdit | undefined
      const next = change(stored)
      left = next === undefined ? stored : (next ?? undefined)
      if (next === null) store.delete(storedKey)
      else if (next !== undefined) store.put(next, storedKey)
    }
    transaction.oncomplete = () => resolve(left)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

async function withDatabase<T>(run: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDatabase()
  return run(db).finally(() => db.close())
}

/** The outbox in IndexedDB. Without IndexedDB nothing is stored, and the edits stay in memory. */
export function indexedDbOfflineEditStorage(): OfflineEditStorage {
  const durable = typeof indexedDB !== 'undefined'
  return {
    durable,
    load: async () => (durable ? withDatabase(loadRecords) : []),
    update: async (key, change) => (durable ? withDatabase((db) => updateRecord(db, key, change)) : undefined),
    count: async () => (durable ? withDatabase((db) => requestResult(db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).count())) : 0),
    // Every vault's records: called only when the account leaves the browser.
    clear: async () => {
      if (durable) await withDatabase((db) => requestResult(db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).clear()))
    },
  }
}
