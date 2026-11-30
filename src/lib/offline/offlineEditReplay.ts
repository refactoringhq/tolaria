import { RemoteError } from '../../../packages/collab-client/src/remoteHttp'
import type { VaultFileOps } from '../vaultBackend/types'
import { requestVaultEntriesReload } from '../vaultEntriesStale'
import { keepEditsInCopy, rememberNoteRevision } from './noteRevisions'
import { loadOfflineEdits, type OfflineEdit, offlineEdits, rejectOfflineEdit, settleOfflineEdit } from './offlineEdits'

/**
 * Sends the offline outbox to the server once the network is back (TOL-422). Every edit is a
 * write that names the revision it was based on, so the server's stale-write rule decides:
 * an unchanged note takes the edit, a note that changed meanwhile keeps the server's version
 * and the edit is saved next to it as a conflict copy. Nothing is overwritten and nothing is
 * dropped. A note created offline is written only if nothing took its path in the meantime.
 */

export interface OfflineReplayResult {
  /** Paths whose edit the server now has at the path itself. */
  written: string[]
  /** Conflict copies the server made of edits it could not take at their path. */
  conflictCopies: string[]
  /** Edits the server refused for good; they leave the queue and wait for the user. */
  rejected: string[]
  /** False when the network failed before every edit was sent; the rest stays queued. */
  complete: boolean
}

export interface OfflineReplayOptions {
  files: Pick<VaultFileOps, 'write'>
  /** The note is open as a live document on this page, which sends its own edits. */
  isLive: (path: string) => boolean
  /** Only these notes' edits; every queued edit when absent. */
  paths?: readonly string[]
}

/** What a conflict copy holds: edits made offline, or a save of a version the note no longer had. */
export type ConflictCopyKind = 'offline' | 'stale'

type ConflictCopyListener = (path: string) => void

const conflictCopyListeners = new Set<ConflictCopyListener>()
let latestConflictCopy: string | undefined
let latestConflictCopyKind: ConflictCopyKind = 'offline'

/** The last conflict copy a save outside a live document made, for the web shell's notice. */
export function offlineConflictCopy(): string | undefined {
  return latestConflictCopy
}

export function offlineConflictCopyKind(): ConflictCopyKind {
  return latestConflictCopyKind
}

export function subscribeOfflineConflictCopies(listener: () => void): () => void {
  conflictCopyListeners.add(listener)
  return () => {
    conflictCopyListeners.delete(listener)
  }
}

export function announceConflictCopy(path: string, kind: ConflictCopyKind): void {
  latestConflictCopy = path
  latestConflictCopyKind = kind
  for (const listener of conflictCopyListeners) listener(path)
}

async function replayEdit(edit: OfflineEdit, { files, isLive }: OfflineReplayOptions, result: OfflineReplayResult): Promise<void> {
  if (edit.live && isLive(edit.path)) {
    await settleOfflineEdit(edit, null)
    return
  }
  const write = await files.write(edit.path, edit.content, { baseRevision: edit.baseRevision })
  if (write.status === 'written') {
    result.written.push(edit.path)
    rememberNoteRevision({ path: edit.path, revision: write.revision })
    await settleOfflineEdit(edit, write.revision)
    return
  }
  // A conflict the server kept no copy of (a folder took the path): sending again cannot help.
  if (!write.copyPath) {
    result.rejected.push(edit.path)
    await rejectOfflineEdit(edit.path)
    return
  }
  // The note changed on the server: its version keeps the path, the edit is in the copy, and
  // the editor's next saves of the same edits go on into that copy.
  result.conflictCopies.push(write.copyPath)
  keepEditsInCopy({ path: edit.path, copyPath: write.copyPath })
  await settleOfflineEdit(edit, null)
}

// Answers that sending the same edit again cannot change: no access, too large, not a note.
// An expired session (401), a timeout or a rate limit can pass, so those are retried.
const RETRYABLE_CLIENT_ERRORS = new Set([401, 408, 409, 425, 429])

export function isPermanentRejection(error: unknown): boolean {
  if (!(error instanceof RemoteError)) return false
  return error.status >= 400 && error.status < 500 && !RETRYABLE_CLIENT_ERRORS.has(error.status)
}

async function failEdit(edit: OfflineEdit, error: unknown, result: OfflineReplayResult): Promise<void> {
  if (isPermanentRejection(error)) {
    console.warn('[offline] The server refused an offline edit:', error)
    result.rejected.push(edit.path)
    await rejectOfflineEdit(edit.path)
    return
  }
  console.warn('[offline] An offline edit could not be sent yet:', error)
  result.complete = false
}

async function replayNow(options: OfflineReplayOptions): Promise<OfflineReplayResult> {
  await loadOfflineEdits()
  const result: OfflineReplayResult = { written: [], conflictCopies: [], rejected: [], complete: true }
  const queued = offlineEdits().filter((edit) => !options.paths || options.paths.includes(edit.path))
  for (const edit of queued) {
    await replayEdit(edit, options, result).catch((error: unknown) => failEdit(edit, error, result))
  }
  if (result.written.length > 0 || result.conflictCopies.length > 0) requestVaultEntriesReload()
  for (const copy of result.conflictCopies) announceConflictCopy(copy, 'offline')
  return result
}

let replaying: Promise<unknown> = Promise.resolve()

/**
 * Sends every queued edit in order. One the network fails for stays queued for the next replay.
 * Replays run one at a time, so an edit is never sent twice on the same base (the second
 * would come back as a conflict copy of the first).
 */
export function replayOfflineEdits(options: OfflineReplayOptions): Promise<OfflineReplayResult> {
  const run = replaying.then(() => replayNow(options))
  replaying = run.catch(() => undefined)
  return run
}
