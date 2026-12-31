import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultWriteOptions, VaultWriteResult } from '../vaultBackend/types'
import { keepOfflineEdit, offlineEdits, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'
import { startOfflineEditSync } from './offlineEditSync'

type Write = (path: string, content: string, options?: VaultWriteOptions) => Promise<VaultWriteResult>

const NOTHING_OPEN = { isLive: () => false, isInStep: () => false }

function setOnline(online: boolean): void {
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(online)
}

beforeEach(() => {
  resetOfflineEditsForTests(memoryOfflineEditStorage())
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('when the offline outbox is sent (TOL-422)', () => {
  it('waits for the network, then sends as soon as it is back', async () => {
    setOnline(false)
    await keepOfflineEdit({ path: 'a.md', content: 'offline', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const stop = startOfflineEditSync({ window, files: { write }, ...NOTHING_OPEN })
    await Promise.resolve()
    expect(write).not.toHaveBeenCalled()

    setOnline(true)
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => expect(offlineEdits()).toEqual([]))
    expect(write).toHaveBeenCalledTimes(1)
    stop()
  })

  it('tries again later while something could not be sent', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    setOnline(true)
    await keepOfflineEdit({ path: 'a.md', content: 'offline', baseRevision: 'rev-1' })
    const write = vi
      .fn<Write>()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValue({ status: 'written', revision: 'rev-2' })
    const stop = startOfflineEditSync({ window, files: { write }, ...NOTHING_OPEN, retryMs: 10, settleMs: 10 })
    await vi.waitFor(() => expect(offlineEdits()).toEqual([]))
    expect(write).toHaveBeenCalledTimes(2)
    stop()
  })

  it('sends an edit kept while online shortly after, and runs one replay at a time', async () => {
    setOnline(true)
    let release: () => void = () => {}
    const write = vi.fn<Write>(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ status: 'written', revision: 'rev-2' })
        }),
    )
    const stop = startOfflineEditSync({ window, files: { write }, ...NOTHING_OPEN, settleMs: 5 })
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    window.dispatchEvent(new Event('online'))
    release()
    await vi.waitFor(() => expect(offlineEdits()).toEqual([]))
    expect(write).toHaveBeenCalledTimes(1)
    stop()
  })

  it('sends nothing while the server cannot be reached for another reason than the network (TOL-639)', async () => {
    setOnline(true)
    let connected = false
    let chance: () => void = () => {}
    await keepOfflineEdit({ path: 'a.md', content: 'typed after the session ended', baseRevision: 'rev-1' })
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    const stop = startOfflineEditSync({
      window,
      files: { write },
      ...NOTHING_OPEN,
      isConnected: () => connected,
      onChance: (listener) => {
        chance = listener
        return () => {}
      },
    })
    window.dispatchEvent(new Event('online'))
    await Promise.resolve()
    expect(write).not.toHaveBeenCalled()

    connected = true
    chance()
    await vi.waitFor(() => expect(offlineEdits()).toEqual([]))
    stop()
  })

  it('rests while everything left is up to open documents, until one of them has sent it (TOL-639)', async () => {
    setOnline(true)
    vi.useFakeTimers()
    const storage = memoryOfflineEditStorage()
    const load = vi.spyOn(storage, 'load')
    resetOfflineEditsForTests(storage)
    let inStep = false
    let chance: () => void = () => {}
    const write = vi.fn<Write>(async () => ({ status: 'written', revision: 'rev-2' }))
    await keepOfflineEdit({ path: 'open.md', content: 'live', baseRevision: 'rev-1', live: true })
    const stop = startOfflineEditSync({
      window,
      files: { write },
      isLive: () => true,
      isInStep: () => inStep,
      onChance: (listener) => {
        chance = listener
        return () => {}
      },
      settleMs: 10,
      retryMs: 10,
    })
    await vi.advanceTimersByTimeAsync(100)
    const reads = load.mock.calls.length
    await vi.advanceTimersByTimeAsync(10_000)
    expect(load.mock.calls.length).toBe(reads)
    expect(offlineEdits()).toHaveLength(1)

    inStep = true
    chance()
    await vi.advanceTimersByTimeAsync(0)
    expect(offlineEdits()).toEqual([])
    expect(write).not.toHaveBeenCalled()
    stop()
  })
})
