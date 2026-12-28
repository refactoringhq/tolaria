import { entriesCacheKey } from '../../../packages/collab-client/src/entriesCache'
import { deviceOwner } from '../account/pagePerson'
import { remoteVaultConfig } from '../vaultBackend/remoteConfig'
import { deleteOutboxOf, editsOf, hasOutbox, requestResult, withOutbox } from './offlineEditDatabase'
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
  /** Gives all of those up; what other people of this browser stored stays theirs. */
  clear(): Promise<void>
}

// Between the vault's key and the record's own: no vault key or path contains it.
const SEPARATOR = '\u0001'

/** The page's vault, as the entries snapshot keys it: each account and shared vault has its own outbox. */
function vaultPrefix(): string {
  return `${entriesCacheKey(remoteVaultConfig() ?? { baseUrl: '' })}${SEPARATOR}`
}

function loadRecords(outbox: IDBObjectStore): Promise<OfflineEdit[]> {
  const prefix = vaultPrefix()
  return requestResult(outbox.getAll(IDBKeyRange.bound(prefix, `${prefix}\uffff`))) as Promise<OfflineEdit[]>
}

function updateRecord(outbox: IDBObjectStore, key: string, change: OfflineEditChange): Promise<OfflineEdit | undefined> {
  return new Promise((resolve, reject) => {
    const { transaction } = outbox
    const storedKey = `${vaultPrefix()}${key}`
    let left: OfflineEdit | undefined
    const read = outbox.get(storedKey)
    read.onsuccess = () => {
      const stored = read.result as OfflineEdit | undefined
      const next = change(stored)
      left = next === undefined ? stored : (next ?? undefined)
      if (next === null) outbox.delete(storedKey)
      else if (next !== undefined) outbox.put(next, storedKey)
    }
    transaction.oncomplete = () => resolve(left)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

/** The outbox in IndexedDB. Without IndexedDB nothing is stored, and the edits stay in memory. */
export function indexedDbOfflineEditStorage(): OfflineEditStorage {
  const durable = hasOutbox()
  return {
    durable,
    load: async () => (durable ? withOutbox('readonly', loadRecords) : []),
    update: async (key, change) => (durable ? withOutbox('readwrite', (outbox) => updateRecord(outbox, key, change)) : undefined),
    count: async () => (durable ? withOutbox('readonly', (outbox) => requestResult(outbox.count(editsOf(deviceOwner())))) : 0),
    clear: () => deleteOutboxOf(deviceOwner()),
  }
}
