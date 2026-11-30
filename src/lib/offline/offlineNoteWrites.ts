import { assertVaultPath } from '../../../packages/collab-client/src/remoteHttp'
import { liveNoteDocument } from '../liveNoteDocuments'
import { createVaultBackend, hasRemoteVault } from '../vaultBackend'
import { keepOfflineEdit, offlineEdit } from './offlineEdits'
import { startOfflineEditSync } from './offlineEditSync'
import { isWebOffline } from './offlineMode'

/**
 * Note saves and creates that go to the offline outbox on the web (TOL-422) instead of the
 * server: while the network is gone, and for a note whose earlier offline edit the server
 * has not received yet, so a newer save never overtakes it.
 */

export function keepsNoteOffline(path: string): boolean {
  return hasRemoteVault() && (isWebOffline() || offlineEdit(path) !== undefined)
}

/**
 * The revision the note was read at, from the service worker's cache when offline. A note it
 * cannot read gets none: the replay then writes it only where nothing is, or as a conflict copy.
 */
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
  const baseRevision = offlineEdit(path) ? null : await revisionOnDevice(path)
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
