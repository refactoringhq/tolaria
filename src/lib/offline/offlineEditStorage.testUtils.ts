import type { OfflineEdit } from './offlineEdits'
import type { OfflineEditStorage } from './offlineEditStorage'

/** An outbox that lives in memory, as a reload would find it. */
export function memoryOfflineEditStorage(initial: OfflineEdit[] = []): OfflineEditStorage & { stored: OfflineEdit[] } {
  const storage = {
    stored: initial,
    load: async () => storage.stored,
    save: async (edits: OfflineEdit[]) => {
      storage.stored = edits
    },
    clear: async () => {
      storage.stored = []
    },
  }
  return storage
}
