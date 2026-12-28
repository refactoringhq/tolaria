import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultWriteOptions, VaultWriteResult } from '../vaultBackend/types'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'

/**
 * Two tabs of the same vault (TOL-422): two outbox instances, each with its own memory, over
 * one shared storage, as two pages share IndexedDB.
 */

type Write = (path: string, content: string, options?: VaultWriteOptions) => Promise<VaultWriteResult>
type Tab = typeof import('./offlineEdits') & typeof import('./offlineEditReplay')

let shared = memoryOfflineEditStorage()

async function openTab(): Promise<Tab> {
  vi.resetModules()
  const outbox = await import('./offlineEdits')
  const replay = await import('./offlineEditReplay')
  outbox.resetOfflineEditsForTests(shared)
  await outbox.loadOfflineEdits()
  return { ...outbox, ...replay }
}

const written = (revision: string): Write => vi.fn<Write>(async () => ({ status: 'written', revision }))

beforeEach(() => {
  shared = memoryOfflineEditStorage()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('two tabs of one vault, offline (TOL-422)', () => {
  it("never overwrite each other's edits, and a reload finds both", async () => {
    const tabA = await openTab()
    const tabB = await openTab()

    await tabA.keepOfflineEdit({ path: 'a.md', content: 'typed in A', baseRevision: 'rev-a' })
    await tabB.keepOfflineEdit({ path: 'b.md', content: 'typed in B', baseRevision: 'rev-b' })
    await tabA.keepOfflineEdit({ path: 'a.md', content: 'typed in A again', baseRevision: 'rev-a' })

    const reloaded = await openTab()
    expect(reloaded.offlineEdits().map(({ path, content }) => [path, content])).toEqual([
      ['a.md', 'typed in A again'],
      ['b.md', 'typed in B'],
    ])
  })

  it("send each other's edits once, never again after one tab sent them", async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    await tabA.keepOfflineEdit({ path: 'a.md', content: 'typed in A', baseRevision: 'rev-1' })
    const writeB = written('rev-2')
    const writeA = written('rev-3')

    await tabB.replayOfflineEdits({ files: { write: writeB }, isLive: () => false, isInStep: () => false })
    await tabA.replayOfflineEdits({ files: { write: writeA }, isLive: () => false, isInStep: () => false })

    expect(writeB).toHaveBeenCalledWith('a.md', 'typed in A', { baseRevision: 'rev-1' })
    expect(writeA).not.toHaveBeenCalled()
    expect(tabA.offlineEdit('a.md')).toBeUndefined()
    expect(shared.stored).toEqual([])
  })

  it('keep what one tab typed while another was sending its earlier edit', async () => {
    const tabA = await openTab()
    const tabB = await openTab()
    await tabA.keepOfflineEdit({ path: 'a.md', content: 'first', baseRevision: 'rev-1' })
    const writeB = vi.fn<Write>(async () => {
      await tabA.keepOfflineEdit({ path: 'a.md', content: 'first, then more', baseRevision: 'rev-1' })
      return { status: 'written', revision: 'rev-2' }
    })

    await tabB.replayOfflineEdits({ files: { write: writeB }, isLive: () => false, isInStep: () => false })

    expect(shared.stored).toEqual([{ path: 'a.md', content: 'first, then more', baseRevision: 'rev-2', live: false }])
  })

  it("keep a refusal another tab is holding for the user to copy", async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const tabA = await openTab()
    const tabB = await openTab()
    await tabA.keepOfflineEdit({ path: 'a.md', content: 'refused', baseRevision: 'rev-1' })
    await tabA.rejectOfflineEdit('a.md')

    await tabB.keepOfflineEdit({ path: 'b.md', content: 'typed in B', baseRevision: 'rev-1' })
    await tabB.dismissRejectedOfflineEdit('not-this-one')

    const reloaded = await openTab()
    expect(reloaded.rejectedOfflineEdits().map((edit) => edit.content)).toEqual(['refused'])
  })

  it('send under one lock shared by every tab of the browser', async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run())
    Object.defineProperty(navigator, 'locks', { value: { request }, configurable: true })
    const tab = await openTab()
    await tab.keepOfflineEdit({ path: 'a.md', content: 'typed', baseRevision: 'rev-1' })

    await tab.replayOfflineEdits({ files: { write: written('rev-2') }, isLive: () => false, isInStep: () => false })

    expect(request).toHaveBeenCalledWith('tolaria-offline-outbox', expect.any(Function))
    Reflect.deleteProperty(navigator, 'locks')
  })
})
