import { assertVaultPath, RemoteError } from '../../../packages/collab-client/src/remoteHttp'
import { confirmAccount, onLoggedInAgain } from '../account/accountStore'
import { openLiveNotes, subscribeLiveNotes } from '../liveNoteDocuments'
import { createVaultBackend, hasRemoteVault } from '../vaultBackend'
import type { VaultWriteResult } from '../vaultBackend/types'
import { requestVaultEntriesReload } from '../vaultEntriesStale'
import { conflictCopyOf, keepEditsInCopy, rememberedNoteRevision } from './noteRevisions'
import { announceConflictCopy, isPermanentRejection, type OfflineReplayOptions } from './offlineEditReplay'
import { keepOfflineEdit, offlineEdit } from './offlineEdits'
import { startOfflineEditSync } from './offlineEditSync'
import { isWebDisconnected } from './offlineMode'

/**
 * Note saves on a Tolaria remote outside a live document (TOL-422): a sheet, a note whose
 * document is not open yet, or any note offline. Online the save is written at once on the
 * revision the editor loaded, so a version someone else saved since becomes a conflict copy
 * instead of being overwritten. Offline, logged out, or when the server cannot be reached, it
 * waits in the outbox, and a newer save of the same note never overtakes one still waiting there.
 */

/** A note body to save: the note's vault-relative path and its whole markdown. */
export interface NoteSave {
  path: string
  content: string
}

export function savesToRemoteVault(): boolean {
  return hasRemoteVault()
}

/**
 * The revision the editor opened the note at, or this page last wrote. Without one the save
 * names no revision, so it is written only where nothing is, else as a conflict copy: a
 * version the editor never showed is never overwritten.
 */
function baseRevisionOf(path: string): string | null {
  return rememberedNoteRevision(path) ?? null
}

/** Only a vault-relative path is kept, as the server's file API would accept it online. */
async function keepOfflineNoteContent({ path, content }: NoteSave): Promise<void> {
  assertVaultPath(path)
  await keepOfflineEdit({ path, content, baseRevision: baseRevisionOf(path) })
}

/** Each note's saves run one after another, so an older one never lands after a newer one. */
const savesInFlight = new Map<string, Promise<unknown>>()

function oneAtATime(path: string, save: () => Promise<void>): Promise<void> {
  const run = (savesInFlight.get(path) ?? Promise.resolve()).then(save)
  const settled = run.catch(() => undefined)
  savesInFlight.set(path, settled)
  void settled.then(() => {
    if (savesInFlight.get(path) === settled) savesInFlight.delete(path)
  })
  return run
}

async function afterConflict(path: string, result: Extract<VaultWriteResult, { status: 'conflict' }>): Promise<void> {
  // Without a copy the server kept nothing (a folder took the path): the save fails, unsaved.
  if (!result.copyPath) throw new RemoteError(409, `"${path}" could not be saved`)
  await keepEditsInCopy({ path, copyPath: result.copyPath }, (copy) => createVaultBackend().files.read(copy))
  announceConflictCopy(result.copyPath, 'stale')
  requestVaultEntriesReload()
}

/** Online: at the note on the version the editor loaded, or into the copy its edits went to. */
async function writeNow({ path, content }: NoteSave): Promise<VaultWriteResult> {
  const { files } = createVaultBackend()
  const copy = conflictCopyOf(path)
  if (copy) return files.write(copy, content, { baseRevision: baseRevisionOf(copy) })
  return files.write(path, content, { baseRevision: baseRevisionOf(path) })
}

async function saveNow(save: NoteSave): Promise<void> {
  if (isWebDisconnected() || offlineEdit(save.path)) return keepOfflineNoteContent(save)
  let result: VaultWriteResult
  try {
    result = await writeNow(save)
  } catch (error) {
    // Refused for good: the save fails and the note stays unsaved. Otherwise it waits.
    if (isPermanentRejection(error)) throw error
    return keepOfflineNoteContent(save)
  }
  if (result.status === 'conflict') await afterConflict(save.path, result)
}

/** Saves a note body on a Tolaria remote, outside its live document. */
export function saveRemoteNoteContent(save: NoteSave): Promise<void> {
  assertVaultPath(save.path)
  return oneAtATime(save.path, () => saveNow(save))
}

export async function keepOfflineNewNote({ path, content }: NoteSave): Promise<void> {
  assertVaultPath(path)
  await keepOfflineEdit({ path, content, baseRevision: null })
}

/** How this page sends its outbox: to its own server, except what open documents send themselves. */
export const WEB_OUTBOX: OfflineReplayOptions = {
  files: {
    write: (path, content, options) => createVaultBackend().files.write(path, content, options),
    read: (path) => createVaultBackend().files.read(path),
  },
  ready: confirmAccount,
  ...openLiveNotes,
}

/** An open note has caught up or was left, or the person has logged in again. */
function onChance(listener: () => void): () => void {
  const stops = [subscribeLiveNotes(listener), onLoggedInAgain(listener)]
  return () => {
    for (const stop of stops) stop()
  }
}

/** Sends the outbox to the page's server whenever it can be reached again. Returns the stop. */
export function startWebOfflineEditSync(win: Window): () => void {
  return startOfflineEditSync({
    window: win,
    ...WEB_OUTBOX,
    isConnected: () => !isWebDisconnected(),
    onChance,
  })
}
