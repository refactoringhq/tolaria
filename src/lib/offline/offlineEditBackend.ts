import { mapProtocolEntryToApp } from '../../../packages/collab-client/src/remoteVaultBackend'
import type { VaultEntry } from '../../types'
import type { VaultBackend, VaultCollabBindings, VaultFile, VaultFileOps } from '../vaultBackend/types'
import { rememberNoteRevision } from './noteRevisions'
import { loadOfflineEdits, type OfflineEdit, offlineEdit, offlineEdits } from './offlineEdits'

/**
 * The remote backend as this device sees it while edits wait in the offline outbox (TOL-422):
 * a note reads as last typed, and a note created offline is listed, also after a reload with
 * the network still gone. Everything else goes to the server (or the service worker's cache).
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

async function readFromServer(files: VaultFileOps, path: string): Promise<VaultFile> {
  const file = await files.read(path)
  rememberNoteRevision(path, file.revision)
  return file
}

async function readAsTyped(files: VaultFileOps, path: string): Promise<VaultFile> {
  await loadOfflineEdits()
  const edit = offlineEdit(path)
  return edit ? { path, content: edit.content, revision: edit.baseRevision ?? '' } : readFromServer(files, path)
}

export function withOfflineEdits<TBindings extends VaultCollabBindings>(backend: VaultBackend<TBindings>): VaultBackend<TBindings> {
  const { files } = backend
  return {
    ...backend,
    files: {
      ...files,
      read: (path) => readAsTyped(files, path),
      list: async () => withOfflineCreates(await files.list()),
      reload: async () => withOfflineCreates(await files.reload()),
    },
  }
}
