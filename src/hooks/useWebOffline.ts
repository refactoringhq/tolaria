import { useSyncExternalStore } from 'react'
import { type OfflineEdit, offlineEdit, offlineEditsVersion, rejectedOfflineEdits, subscribeOfflineEdits } from '../lib/offline/offlineEdits'
import { offlineConflictCopy, subscribeOfflineConflictCopies } from '../lib/offline/offlineEditReplay'
import { hasOfflineRead } from '../lib/offline/offlineMode'
import { useNetworkStatus } from './useNetworkStatus'

/** Web only: true while the network is gone. Notes stay editable; the outbox keeps the edits. */
export function useWebOffline(): boolean {
  const { isOffline } = useNetworkStatus()
  return isOffline && hasOfflineRead()
}

/** The note has an offline edit the server has not received yet (TOL-422). */
export function useOfflineEditPending(path: string | null): boolean {
  useSyncExternalStore(subscribeOfflineEdits, offlineEditsVersion)
  return path !== null && offlineEdit(path) !== undefined
}

/** The latest conflict copy an offline edit became when it was sent, if any. */
export function useOfflineConflictCopy(): string | undefined {
  return useSyncExternalStore(subscribeOfflineConflictCopies, offlineConflictCopy)
}

/** Offline edits the server refused for good, waiting for the user to copy them (TOL-422). */
export function useRejectedOfflineEdits(): OfflineEdit[] {
  useSyncExternalStore(subscribeOfflineEdits, offlineEditsVersion)
  return rejectedOfflineEdits()
}
