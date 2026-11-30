import { assertVaultPath, RemoteError } from '../../../packages/collab-client/src/remoteHttp'
import { liveNoteDocument } from '../liveNoteDocuments'
import { createVaultBackend, hasRemoteVault } from '../vaultBackend'
import type { VaultWriteResult } from '../vaultBackend/types'
import { requestVaultEntriesReload } from '../vaultEntriesStale'
import { conflictCopyOf, keepEditsInCopy, rememberedNoteRevision } from './noteRevisions'
import { announceConflictCopy, isPermanentRejection } from './offlineEditReplay'
import { keepOfflineEdit, offlineEdit } from './offlineEdits'
import { startOfflineEditSync } from './offlineEditSync'
import { isWebOffline } from './offlineMode'

/**
 * Note saves on a Tolaria remote outside a live document (TOL-422): a sheet, a note whose
 * document is not open yet, or any note offline. Online the save is written at once on the
 * revision the editor loaded, so a version someone else saved since becomes a conflict copy
 * instead of being overwritten. Offline, or when the server cannot be reached, it waits in the
 * outbox, and a newer save of the same note never overtakes one still waiting there.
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
 * The revision the note was read at on this page, else as the server (or, offline, the
 * service worker's cache) has it now. A note that cannot be read gets none: the replay then
 * writes it only where nothing is, or as a conflict copy.
 */
async function baseRevisionOf(path: string): Promise<string | null> {
  return rememberedNoteRevision(path) ?? (await revisionOnDevice(path))
}

function revisionOnDevice(path: string): Promise<string | null> {
  return createVaultBackend()
    .files.read(path)
    .then(
      (file) => file.revision || null,
      () => null,
    )
}

/** Only a vault-relative path is kept, as the server's file API would accept it online. */
async function keepOfflineNoteContent({ path, content }: NoteSave): Promise<void> {
  assertVaultPath(path)
  const baseRevision = offlineEdit(path) ? null : await baseRevisionOf(path)
  await keepOfflineEdit({ path, content, baseRevision })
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

function afterConflict(path: string, result: Extract<VaultWriteResult, { status: 'conflict' }>): void {
  // Without a copy the server kept nothing (a folder took the path): the save fails, unsaved.
  if (!result.copyPath) throw new RemoteError(409, `"${path}" could not be saved`)
  keepEditsInCopy({ path, copyPath: result.copyPath })
  announceConflictCopy(result.copyPath, 'stale')
  requestVaultEntriesReload()
}

/** Online: at the note on the version the editor loaded, or into the copy its edits went to. */
async function writeNow({ path, content }: NoteSave): Promise<VaultWriteResult> {
  const { files } = createVaultBackend()
  const copy = conflictCopyOf(path)
  if (copy) return files.write(copy, content)
  return files.write(path, content, { baseRevision: await baseRevisionOf(path) })
}

async function saveNow(save: NoteSave): Promise<void> {
  if (isWebOffline() || offlineEdit(save.path)) return keepOfflineNoteContent(save)
  let result: VaultWriteResult
  try {
    result = await writeNow(save)
  } catch (error) {
    // Refused for good: the save fails and the note stays unsaved. Otherwise it waits.
    if (isPermanentRejection(error)) throw error
    return keepOfflineNoteContent(save)
  }
  if (result.status === 'conflict') afterConflict(save.path, result)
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

/** Sends the outbox to the page's server whenever the network is back. Returns the stop. */
export function startWebOfflineEditSync(win: Window): () => void {
  return startOfflineEditSync({
    window: win,
    files: { write: (path, content, options) => createVaultBackend().files.write(path, content, options) },
    isLive: (path) => liveNoteDocument(path) !== null,
  })
}
