import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RemoteError } from '../../../packages/collab-client/src/remoteHttp'
import type { VaultWriteOptions, VaultWriteResult } from '../vaultBackend/types'
import { VAULT_ENTRIES_STALE_EVENT } from '../vaultEntriesStale'
import {
  isPermanentRejection,
  offlineConflictCopy,
  offlineConflictCopyKind,
  replayOfflineEdits,
  subscribeOfflineConflictCopies,
} from './offlineEditReplay'
import { conflictCopyOf, forgetNoteRevisions, rememberedNoteRevision } from './noteRevisions'
import { keepOfflineEdit, offlineEdit, offlineEdits, rejectedOfflineEdits, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

type Write = (path: string, content: string, options?: VaultWriteOptions) => Promise<VaultWriteResult>

const NOTHING_OPEN = { isLive: () => false, isInStep: () => false }

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
  forgetNoteRevisions()
})

describe('sending the offline outbox on reconnect (TOL-422)', () => {
  it('writes every edit on the revision it was based on, and a new note only where nothing is', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'edited', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'new.md', content: '# New', baseRevision: null })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const stale = vi.fn()
    window.addEventListener(VAULT_ENTRIES_STALE_EVENT, stale)

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    window.removeEventListener(VAULT_ENTRIES_STALE_EVENT, stale)
    expect(write.mock.calls).toEqual([
      ['a.md', 'edited', { baseRevision: 'rev-1' }],
      ['new.md', '# New', { baseRevision: null }],
    ])
    expect(result).toEqual({ written: ['a.md', 'new.md'], conflictCopies: [], rejected: [], waiting: [], complete: true })
    expect(rememberedNoteRevision('a.md')).toBe('rev-2')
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

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    stop()
    expect(result.conflictCopies).toEqual(['a (conflict 2026-11-29 2300).md'])
    expect(offlineConflictCopy()).toBe('a (conflict 2026-11-29 2300).md')
    expect(offlineConflictCopyKind()).toBe('offline')
    expect(conflictCopyOf('a.md')).toBe('a (conflict 2026-11-29 2300).md')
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

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    expect(result).toEqual({ written: ['b.md'], conflictCopies: [], rejected: [], waiting: [], complete: false })
    expect(offlineEdits().map((edit) => edit.path)).toEqual(['a.md'])
    vi.restoreAllMocks()
  })

  it('leaves an edit typed into a document still open here to that document', async () => {
    await keepOfflineEdit({ path: 'open.md', content: 'live', baseRevision: 'rev-1', live: true })
    await keepOfflineEdit({ path: 'closed.md', content: 'live', baseRevision: 'rev-1', live: true })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const isOpen = (path: string) => path === 'open.md'

    await replayOfflineEdits({ files: { write }, isLive: isOpen, isInStep: isOpen })

    expect(write.mock.calls.map(([path]) => path)).toEqual(['closed.md'])
    expect(offlineEdits()).toEqual([])
  })

  it('keeps its copy until that document has sent it (TOL-639)', async () => {
    await keepOfflineEdit({ path: 'open.md', content: 'live', baseRevision: 'rev-1', live: true })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const open = { files: { write }, isLive: () => true }

    const cutOff = await replayOfflineEdits({ ...open, isInStep: () => false })
    expect(cutOff).toEqual({ written: [], conflictCopies: [], rejected: [], waiting: ['open.md'], complete: true })
    expect(offlineEdit('open.md')?.content).toBe('live')

    const caughtUp = await replayOfflineEdits({ ...open, isInStep: () => true })
    expect(caughtUp.waiting).toEqual([])
    expect(offlineEdits()).toEqual([])
    expect(write).not.toHaveBeenCalled()
  })

  it('stops sending an edit the server refused for good, and keeps it for the user to copy', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await keepOfflineEdit({ path: 'viewer.md', content: 'typed before access changed', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'ok.md', content: 'fine', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async (path) => {
      if (path === 'viewer.md') throw new RemoteError(403, 'the server answered 403')
      return { status: 'written', revision: 'rev-2' }
    })

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })
    await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    expect(result).toEqual({ written: ['ok.md'], conflictCopies: [], rejected: ['viewer.md'], waiting: [], complete: true })
    expect(write.mock.calls.filter(([path]) => path === 'viewer.md')).toHaveLength(1)
    expect(offlineEdit('viewer.md')).toBeUndefined()
    expect(rejectedOfflineEdits()).toEqual([
      expect.objectContaining({ path: 'viewer.md', content: 'typed before access changed', rejectedId: expect.any(String) }),
    ])
    vi.restoreAllMocks()
  })

  it.each([401, 429, 503])('keeps retrying an edit the server answered %i for', async (status) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => {
      throw new RemoteError(status, `the server answered ${status}`)
    })

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    expect(result).toMatchObject({ rejected: [], waiting: [], complete: false })
    expect(offlineEdit('a.md')).toBeDefined()
    expect(rejectedOfflineEdits()).toEqual([])
    vi.restoreAllMocks()
  })

  it('refuses for good a conflict the server kept no copy of', async () => {
    await keepOfflineEdit({ path: 'folder-now.md', content: 'typed', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({ status: 'conflict', current: null }))

    const result = await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN })

    expect(result).toMatchObject({ rejected: ['folder-now.md'], conflictCopies: [] })
    expect(offlineEdit('folder-now.md')).toBeUndefined()
    expect(rejectedOfflineEdits().map((edit) => edit.path)).toEqual(['folder-now.md'])
  })

  it('sends only the notes asked for', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await keepOfflineEdit({ path: 'b.md', content: 'two', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))

    await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN, paths: ['b.md'] })

    expect(write.mock.calls.map(([path]) => path)).toEqual(['b.md'])
    expect(offlineEdits().map((edit) => edit.path)).toEqual(['a.md'])
  })

  it('never sends the same edit twice when two replays overlap', async () => {
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))

    await Promise.all([
      replayOfflineEdits({ files: { write }, ...NOTHING_OPEN }),
      replayOfflineEdits({ files: { write }, ...NOTHING_OPEN }),
    ])

    expect(write).toHaveBeenCalledTimes(1)
  })
})

describe('an outbox that may belong to a vault that is gone (TOL-676)', () => {
  const written: Write = async () => ({ status: 'written', revision: 'rev-2' })

  it('is sent as it is once that is known', async () => {
    const storage = memoryOfflineEditStorage()
    resetOfflineEditsForTests(storage)
    await keepOfflineEdit({ path: 'a.md', content: 'typed into the old vault', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(written)
    const ready = vi.fn(() => storage.clear())

    await replayOfflineEdits({ files: { write }, ...NOTHING_OPEN, ready })

    expect(ready).toHaveBeenCalledTimes(1)
    expect(write).not.toHaveBeenCalled()
    expect(offlineEdits()).toEqual([])
  })

  it('asks nothing while there is nothing to send', async () => {
    const ready = vi.fn(async () => {})
    const options = { files: { write: written }, ...NOTHING_OPEN, ready }
    await replayOfflineEdits(options)
    await keepOfflineEdit({ path: 'a.md', content: 'typed', baseRevision: 'rev-1' })
    await replayOfflineEdits({ ...options, paths: ['b.md'] })
    expect(ready).not.toHaveBeenCalled()
  })
})

describe('which refusals are for good', () => {
  it('counts only client errors that sending again cannot change', () => {
    expect(isPermanentRejection(new RemoteError(403, 'forbidden'))).toBe(true)
    expect(isPermanentRejection(new RemoteError(413, 'too large'))).toBe(true)
    expect(isPermanentRejection(new RemoteError(400, 'not a vault path'))).toBe(true)
    expect(isPermanentRejection(new RemoteError(401, 'expired'))).toBe(false)
    expect(isPermanentRejection(new RemoteError(500, 'server'))).toBe(false)
    expect(isPermanentRejection(new TypeError('Failed to fetch'))).toBe(false)
  })
})
