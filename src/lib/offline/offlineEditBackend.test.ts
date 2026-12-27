import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultEntry } from '../../types'
import { registerLiveNoteDocument } from '../liveNoteDocuments'
import { liveNote } from '../liveNoteDocuments.testUtils'
import type { VaultBackend, VaultFileOps } from '../vaultBackend/types'
import { offlineCreatedEntry, withOfflineEdits } from './offlineEditBackend'
import { keepOfflineEdit, offlineEdits, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

const listed = { path: 'a.md', filename: 'a.md', title: 'A' } as VaultEntry

function backend() {
  const files = {
    read: vi.fn(async (path: string) => ({ path, content: 'server', revision: 'rev-1' })),
    list: vi.fn(async () => [listed]),
    reload: vi.fn(async () => [listed]),
    write: vi.fn(),
  } as unknown as VaultFileOps
  return withOfflineEdits({ kind: 'remote', files } as unknown as VaultBackend)
}

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
})

describe('the remote backend through the offline outbox (TOL-422)', () => {
  it('reads a note as last typed on this device, and any other from the server', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'typed offline', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'new.md', content: '# New', baseRevision: null })
    const { files } = backend()
    await expect(files.read('a.md')).resolves.toEqual({ path: 'a.md', content: 'typed offline', revision: 'rev-1' })
    await expect(files.read('new.md')).resolves.toEqual({ path: 'new.md', content: '# New', revision: '' })
    await expect(files.read('b.md')).resolves.toMatchObject({ content: 'server' })
  })

  it('lists the notes created offline after the server\'s, once', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'typed offline', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'drafts/idea.md', content: '# Big idea\n\nBody', baseRevision: null })
    const { files } = backend()
    const entries = await files.list()
    expect(entries.map((entry) => entry.path)).toEqual(['a.md', 'drafts/idea.md'])
    expect(entries[1]).toMatchObject({ filename: 'idea.md', title: 'Big idea', hasH1: true, wordCount: 4 })
    expect((await files.reload()).map((entry) => entry.path)).toEqual(['a.md', 'drafts/idea.md'])
  })

  it('titles a new note without a heading after its file name', () => {
    expect(offlineCreatedEntry({ path: 'untitled-note-1.md', content: 'text', baseRevision: null, live: false })).toMatchObject({
      title: 'untitled-note-1',
      hasH1: false,
      fileKind: 'markdown',
    })
  })
})

describe('an open note whose connection is lost, and what it still has to send (TOL-639)', () => {
  const EDIT = { content: 'typed meanwhile', baseRevision: 'rev-1', live: true }
  const REMOTE = window as { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }
  const unregisters: (() => void)[] = []

  function serverFiles() {
    const files = {
      write: vi.fn(),
      rename: vi.fn(async () => ({ newPath: 'plans/my-title.md' })),
      renameFolder: vi.fn(async () => ({ oldPath: 'drafts', newPath: 'plans', updatedFiles: 0 })),
      delete: vi.fn(async (paths: string[]) => paths.filter((path) => path !== 'missing.md')),
      deleteFolder: vi.fn(async (path: string) => path),
    }
    const seen = withOfflineEdits({ kind: 'remote', files: files as unknown as VaultFileOps } as unknown as VaultBackend)
    return { files, seen: seen.files }
  }

  async function typeInto(...paths: string[]): Promise<void> {
    for (const path of paths) {
      unregisters.push(registerLiveNoteDocument(liveNote(path, 'offline')))
      await keepOfflineEdit({ path, ...EDIT })
    }
  }

  beforeEach(() => {
    REMOTE.TOLARIA_REMOTE_URL = 'https://server.test'
    REMOTE.TOLARIA_REMOTE_TOKEN = 'token'
  })

  afterEach(() => {
    for (const unregister of unregisters.splice(0)) unregister()
    delete REMOTE.TOLARIA_REMOTE_URL
    delete REMOTE.TOLARIA_REMOTE_TOKEN
  })

  it('goes along when the note is renamed or moved', async () => {
    await typeInto('untitled.md')
    const { files, seen } = serverFiles()
    await seen.rename({ path: 'untitled.md', newTitle: 'My title' } as Parameters<VaultFileOps['rename']>[0])
    expect(offlineEdits()).toEqual([{ path: 'plans/my-title.md', ...EDIT }])
    expect(files.write).not.toHaveBeenCalled()
  })

  it('goes along when its folder is renamed', async () => {
    await typeInto('drafts/a.md', 'drafts/deep/b.md', 'drafts-old/c.md')
    await serverFiles().seen.renameFolder({ folderPath: 'drafts', newName: 'plans' })
    expect(offlineEdits().map(({ path }) => path).toSorted()).toEqual(['drafts-old/c.md', 'plans/a.md', 'plans/deep/b.md'])
  })

  it('is gone with a note that was deleted, and stays with one that was not', async () => {
    await typeInto('a.md', 'missing.md')
    await serverFiles().seen.delete(['a.md', 'missing.md'])
    expect(offlineEdits().map(({ path }) => path)).toEqual(['missing.md'])
  })

  it('is gone with its folder', async () => {
    await typeInto('drafts/a.md', 'b.md')
    await serverFiles().seen.deleteFolder('drafts')
    expect(offlineEdits().map(({ path }) => path)).toEqual(['b.md'])
  })
})
