import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultWriteOptions, VaultWriteResult } from '../vaultBackend/types'
import { VAULT_ENTRIES_STALE_EVENT } from '../vaultEntriesStale'
import { offlineConflictCopy, replayOfflineEdits, subscribeOfflineConflictCopies } from './offlineEditReplay'
import { keepOfflineEdit, offlineEdit, offlineEdits, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

type Write = (path: string, content: string, options?: VaultWriteOptions) => Promise<VaultWriteResult>

const notLive = () => false

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
})

describe('sending the offline outbox on reconnect (TOL-422)', () => {
  it('writes every edit on the revision it was based on, and a new note only where nothing is', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'edited', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'new.md', content: '# New', baseRevision: null })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const stale = vi.fn()
    window.addEventListener(VAULT_ENTRIES_STALE_EVENT, stale)

    const result = await replayOfflineEdits({ files: { write }, isLive: notLive })

    window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, stale)
    expect(write.mock.calls).toEqual([
      ['a.md', 'edited', { baseRevision: 'rev-1' }],
      ['new.md', '# New', { baseRevision: null }],
    ])
    expect(result).toEqual({ written: ['a.md', 'new.md'], conflictCopies: [], complete: true })
    expect(offlineEdits()).toEqual([])
    expect(stale).toHaveBeenCalledTimes(1)
  })

  it('keeps both versions when the note changed on the server meanwhile', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'offline version', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({
      status: 'conflict',
      copyPath: 'a (conflict 2026-11-29 2300).md',
      current: { path: 'a.md', content: 'server version', revision: 'rev-5' },
    }))
    const announced = vi.fn()
    const stop = subscribeOfflineConflictCopies(announced)

    const result = await replayOfflineEdits({ files: { write }, isLive: notLive })

    stop()
    expect(result.conflictCopies).toEqual(['a (conflict 2026-11-29 2300).md'])
    expect(offlineConflictCopy()).toBe('a (conflict 2026-11-29 2300).md')
    expect(announced).toHaveBeenCalledTimes(1)
    expect(offlineEdit('a.md')).toBeUndefined()
  })

  it('keeps an edit the network failed for, and still sends the others', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'b.md', content: 'two', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async (path) => {
      if (path === 'a.md') throw new TypeError('Failed to fetch')
      return { status: 'written', revision: 'rev-2' }
    })

    const result = await replayOfflineEdits({ files: { write }, isLive: notLive })

    expect(result).toEqual({ written: ['b.md'], conflictCopies: [], complete: false })
    expect(offlineEdits().map((edit) => edit.path)).toEqual(['a.md'])
    vi.restoreAllMocks()
  })

  it('leaves an edit typed into a document still open here to that document', async () => {
    await keepOfflineEdit({ path: 'open.md', content: 'live', baseRevision: 'rev-1', live: true })
    await keepOfflineEdit({ path: 'closed.md', content: 'live', baseRevision: 'rev-1', live: true })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))

    await replayOfflineEdits({ files: { write }, isLive: (path) => path === 'open.md' })

    expect(write.mock.calls.map(([path]) => path)).toEqual(['closed.md'])
    expect(offlineEdits()).toEqual([])
  })
})
