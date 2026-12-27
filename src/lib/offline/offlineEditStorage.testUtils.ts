import { type OfflineEdit, offlineEditKey } from './offlineEdits'
import type { OfflineEditStorage } from './offlineEditStorage'

/**
 * An outbox that lives in memory, as a reload (or another tab) would find it. Every update
 * runs on what is stored at that moment, like an IndexedDB transaction.
 */
export function memoryOfflineEditStorage(initial: OfflineEdit[] = []): OfflineEditStorage & { readonly stored: OfflineEdit[] } {
  const records = new Map(initial.map((edit): [string, OfflineEdit] => [offlineEditKey(edit), edit]))
  return {
    durable: true,
    get stored() {
      return [...records.values()]
    },
    load: async () => [...records.values()],
    update: async (key, change) => {
      const stored = records.get(key)
      const next = change(stored)
      if (next === undefined) return stored
      if (next === null) records.delete(key)
      else records.set(key, next)
      return next ?? undefined
    },
    count: async () => records.size,
    clear: async () => {
      records.clear()
    },
  }
}
