import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultEntry } from '../../types'
import type { VaultBackend, VaultFileOps } from '../vaultBackend/types'
import { offlineCreatedEntry, withOfflineEdits } from './offlineEditBackend'
import { keepOfflineEdit, resetOfflineEditsForTests } from './offlineEdits'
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
