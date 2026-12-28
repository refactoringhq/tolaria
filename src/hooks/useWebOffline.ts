import { useSyncExternalStore } from 'react'
import { type OfflineEdit, offlineEdit, offlineEdits, offlineEditsVersion, rejectedOfflineEdits, subscribeOfflineEdits } from '../lib/offline/offlineEdits'
import { offlineConflictCopy, subscribeOfflineConflictCopies } from '../lib/offline/offlineEditReplay'
import { hasOfflineRead } from '../lib/offline/offlineMode'
import { useAccount } from './useAccount'
import { useNetworkStatus } from './useNetworkStatus'

/** Web only: true while the network is gone. Notes stay editable; the outbox keeps the edits. */
export function useWebOffline(): boolean {
  const { isOffline } = useNetworkStatus()
  return isOffline && hasOfflineRead()
}

/** Web only: true while nothing reaches the server, without a network or without a session (TOL-639). */
export function useWebDisconnected(): boolean {
  const offline = useWebOffline()
  const { status } = useAccount()
  return offline || status === 'logged_out'
}

/** Web only: the notes with changes that wait until the person logs in again; null while their session holds. */
export function useUnsentChanges(): number | null {
  useSyncExternalStore(subscribeOfflineEdits, offlineEditsVersion)
  const { status } = useAccount()
  return status === 'logged_out' ? offlineEdits().length : null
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
