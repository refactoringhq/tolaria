import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultWriteOptions, VaultWriteResult } from '../vaultBackend/types'
import { keepOfflineEdit, offlineEdits, resetOfflineEditsForTests } from './offlineEdits'
import { memoryOfflineEditStorage } from './offlineEditStorage.testUtils'
import { startOfflineEditSync } from './offlineEditSync'

type Write = (path: string, content: string, options?: VaultWriteOptions) => Promise<VaultWriteResult>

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
    const stop = startOfflineEditSync({ window, files: { write }, isLive: () => false })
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
    const stop = startOfflineEditSync({ window, files: { write }, isLive: () => false, retryMs: 10, settleMs: 10 })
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
    const stop = startOfflineEditSync({ window, files: { write }, isLive: () => false, settleMs: 5 })
    await keepOfflineEdit({ path: 'a.md', content: 'one', baseRevision: 'rev-1' })
    await vi.waitFor(() => expect(write).toHaveBeenCalledTimes(1))
    window.dispatchEvent(new Event('online'))
    release()
    await vi.waitFor(() => expect(offlineEdits()).toEqual([]))
    expect(write).toHaveBeenCalledTimes(1)
    stop()
  })
})
