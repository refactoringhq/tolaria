import { assertVaultPath } from '../../../packages/collab-client/src/remoteHttp'
import { liveNoteDocument } from '../liveNoteDocuments'
import { createVaultBackend, hasRemoteVault } from '../vaultBackend'
import { rememberedNoteRevision } from './noteRevisions'
import { keepOfflineEdit, offlineEdit } from './offlineEdits'
import { startOfflineEditSync } from './offlineEditSync'

/**
 * Note saves on a Tolaria remote outside a live document (a sheet, a note whose document is
 * not open yet, or any note offline) go through the outbox (TOL-422): kept on this device,
 * then written on the revision they were based on. Online the outbox is sent a second later,
 * offline on reconnect; a newer save of the same note never overtakes an unsent one.
 */

export function savesNoteThroughOutbox(): boolean {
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
export async function keepOfflineNoteContent(path: string, content: string): Promise<void> {
  assertVaultPath(path)
  const baseRevision = offlineEdit(path) ? null : await baseRevisionOf(path)
  await keepOfflineEdit({ path, content, baseRevision })
}

export async function keepOfflineNewNote(path: string, content: string): Promise<void> {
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
