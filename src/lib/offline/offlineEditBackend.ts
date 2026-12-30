import { mapProtocolEntryToApp } from '../../../packages/collab-client/src/remoteVaultBackend'
import type { VaultEntry } from '../../types'
import { confirmAccount } from '../account/accountStore'
import { openLiveNotes } from '../liveNoteDocuments'
import type { VaultBackend, VaultCollabBindings, VaultFile, VaultFileOps, VaultFolderRenameResult } from '../vaultBackend/types'
import { moveNoteRevision, rememberNoteRevision } from './noteRevisions'
import { replayOfflineEdits } from './offlineEditReplay'
import { dropOfflineEdit, loadOfflineEdits, moveOfflineEdit, type OfflineEdit, offlineEdit, offlineEdits } from './offlineEdits'
import { isWebDisconnected } from './offlineMode'

/**
 * The remote backend as this device sees it while edits wait in the offline outbox (TOL-422):
 * a note reads as last typed, and a note created offline is listed, also after a reload with
 * the network still gone. Online, a note's waiting edit is sent before the note is read,
 * renamed or deleted, so none of them acts on a version the server does not have yet. What an
 * open document still has to send itself goes where its note goes. Every write the server takes
 * records the note's new revision. Everything else goes to the server (or the service worker's
 * cache).
 */

const H1 = /^#\s+(.+)$/mu

function fileName(path: string): string {
  return path.split('/').pop() ?? path
}

function titleOf({ path, content }: OfflineEdit): string {
  return H1.exec(content)?.[1]?.trim() ?? fileName(path).replace(/\.md$/u, '')
}

/** The entry of a note that so far exists only in the outbox. */
export function offlineCreatedEntry(edit: OfflineEdit): VaultEntry {
  return mapProtocolEntryToApp({
    path: edit.path,
    filename: fileName(edit.path),
    title: titleOf(edit),
    fileSize: edit.content.length,
    snippet: '',
    wordCount: edit.content.split(/\s+/u).filter(Boolean).length,
    hasH1: H1.test(edit.content),
    fileKind: 'markdown',
  })
}

async function withOfflineCreates(entries: VaultEntry[]): Promise<VaultEntry[]> {
  await loadOfflineEdits()
  const listed = new Set(entries.map((entry) => entry.path))
  const created = offlineEdits().filter((edit) => edit.baseRevision === null && !listed.has(edit.path))
  return created.length === 0 ? entries : [...entries, ...created.map(offlineCreatedEntry)]
}

/** Sends the waiting edits of `paths`, if any and if the server can be reached; one that fails stays. */
async function sendWaitingEdits(write: VaultFileOps['write'], paths: readonly string[]): Promise<void> {
  await loadOfflineEdits()
  if (isWebDisconnected() || !paths.some((path) => offlineEdit(path))) return
  await replayOfflineEdits({ files: { write }, ready: confirmAccount, ...openLiveNotes, paths })
}

async function readAsTyped(files: VaultFileOps, path: string): Promise<VaultFile> {
  await sendWaitingEdits(files.write, [path])
  const edit = offlineEdit(path)
  return edit ? { path, content: edit.content, revision: edit.baseRevision ?? '' } : files.read(path)
}

/** Notes inside the folder whose edits still wait to be sent. */
function waitingIn(folderPath: string): string[] {
  const prefix = `${folderPath.replace(/\/+$/u, '')}/`
  return offlineEdits()
    .map((edit) => edit.path)
    .filter((path) => path.startsWith(prefix))
}

async function moveWaitingEdits({ oldPath, newPath }: VaultFolderRenameResult): Promise<void> {
  await Promise.all(waitingIn(oldPath).map((from) => moveOfflineEdit({ from, to: `${newPath}${from.slice(oldPath.length)}` })))
}

async function dropWaitingEdits(paths: readonly string[]): Promise<void> {
  await Promise.all(paths.map(dropOfflineEdit))
}

function recordingWrites(files: VaultFileOps): VaultFileOps['write'] {
  return async (path, content, options) => {
    const result = await files.write(path, content, options)
    if (result.status === 'written') rememberNoteRevision({ path, revision: result.revision })
    return result
  }
}

export function withOfflineEdits<TBindings extends VaultCollabBindings>(backend: VaultBackend<TBindings>): VaultBackend<TBindings> {
  const write = recordingWrites(backend.files)
  const files = { ...backend.files, write }
  return {
    ...backend,
    files: {
      ...files,
      read: (path) => readAsTyped(files, path),
      rename: async (request) => {
        await sendWaitingEdits(write, [request.path])
        const renamed = await files.rename(request)
        const move = { from: request.path, to: renamed.newPath }
        moveNoteRevision(move)
        await moveOfflineEdit(move)
        return renamed
      },
      delete: async (paths) => {
        await sendWaitingEdits(write, paths)
        const deleted = await files.delete(paths)
        await dropWaitingEdits(deleted)
        return deleted
      },
      renameFolder: async (request) => {
        await sendWaitingEdits(write, waitingIn(request.folderPath))
        const renamed = await files.renameFolder(request)
        await moveWaitingEdits(renamed)
        return renamed
      },
      deleteFolder: async (folderPath) => {
        await sendWaitingEdits(write, waitingIn(folderPath))
        const deleted = await files.deleteFolder(folderPath)
        await dropWaitingEdits(waitingIn(folderPath))
        return deleted
      },
      list: async () => withOfflineCreates(await files.list()),
      reload: async () => withOfflineCreates(await files.reload()),
    },
  }
}
