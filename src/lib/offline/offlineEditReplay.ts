import { RemoteError } from '../../../packages/collab-client/src/remoteHttp'
import type { VaultFileOps } from '../vaultBackend/types'
import { requestVaultEntriesReload } from '../vaultEntriesStale'
import { keepEditsInCopy, rememberNoteRevision } from './noteRevisions'
import { type OfflineEdit, offlineEdits, refreshOfflineEdits, rejectOfflineEdit, settleOfflineEdit } from './offlineEdits'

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
  /** Edits an open live document still has to send itself; their copies stay queued until it has. */
  waiting: string[]
  /** False when the network failed before every edit was sent; the rest stays queued. */
  complete: boolean
}

export interface OfflineReplayOptions {
  /** Writes the edits; reads, when given, a conflict copy's revision for the next saves into it. */
  files: Pick<VaultFileOps, 'write'> & Partial<Pick<VaultFileOps, 'read'>>
  /** The note is open as a live document on this page, which sends its own edits. */
  isLive: (path: string) => boolean
  /** That document has sent them: the server has everything typed into it. */
  isInStep: (path: string) => boolean
  /** Only these notes' edits; every queued edit when absent. */
  paths?: readonly string[]
  /**
   * Waits until it is known whether the outbox still belongs to the vault it goes to, and
   * empties it otherwise (TOL-676). Called only when there is something to send.
   */
  ready?: () => Promise<void>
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

async function replayEdit(edit: OfflineEdit, { files, isLive, isInStep }: OfflineReplayOptions, result: OfflineReplayResult): Promise<void> {
  if (edit.live && isLive(edit.path)) {
    if (isInStep(edit.path)) await settleOfflineEdit(edit, null)
    else result.waiting.push(edit.path)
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
  await keepEditsInCopy({ path: edit.path, copyPath: write.copyPath }, files.read)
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

/** What every tab of the vault has queued now: another tab may have kept or sent edits. */
async function queuedEdits({ paths }: OfflineReplayOptions): Promise<OfflineEdit[]> {
  await refreshOfflineEdits()
  return offlineEdits().filter((edit) => !paths || paths.includes(edit.path))
}

/** What is still there to send once that is allowed. */
async function editsToSend(options: OfflineReplayOptions): Promise<OfflineEdit[]> {
  const queued = await queuedEdits(options)
  if (!options.ready || queued.length === 0) return queued
  await options.ready()
  return queuedEdits(options)
}

async function replayNow(options: OfflineReplayOptions): Promise<OfflineReplayResult> {
  const result: OfflineReplayResult = { written: [], conflictCopies: [], rejected: [], waiting: [], complete: true }
  for (const edit of await editsToSend(options)) {
    await replayEdit(edit, options, result).catch((error: unknown) => failEdit(edit, error, result))
  }
  if (result.written.length > 0 || result.conflictCopies.length > 0) requestVaultEntriesReload()
  for (const copy of result.conflictCopies) announceConflictCopy(copy, 'offline')
  return result
}

let replaying: Promise<unknown> = Promise.resolve()

const OUTBOX_LOCK = 'tolaria-offline-outbox'

/** One tab of the browser sends at a time, so two tabs never send the same edit. */
async function acrossTabs<T>(run: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? await locks.request(OUTBOX_LOCK, run) : run()
}

/**
 * Sends every queued edit in order. One the network fails for stays queued for the next replay.
 * Replays run one at a time, in this tab and across the browser's tabs, each on the outbox
 * as stored right then, so an edit is never sent twice on the same base (the second would
 * come back as a conflict copy of the first).
 */
export function replayOfflineEdits(options: OfflineReplayOptions): Promise<OfflineReplayResult> {
  const run = replaying.then(() => acrossTabs(() => replayNow(options)))
  replaying = run.catch(() => undefined)
  return run
}
