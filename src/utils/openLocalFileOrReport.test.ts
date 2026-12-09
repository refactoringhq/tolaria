import { afterEach, describe, expect, it, vi } from 'vitest'
import { subscribeToExternalOpenFailures } from './externalOpenFailure'
import { openLocalFileOrReport } from './openLocalFileOrReport'
import { openLocalFile } from './url'

vi.mock('./url', () => ({
  openLocalFile: vi.fn(),
}))

const mockOpenLocalFile = vi.mocked(openLocalFile)

describe('openLocalFileOrReport', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    mockOpenLocalFile.mockReset()
  })

  it('opens the file inside the vault without reporting a failure', async () => {
    const listener = vi.fn()
    const unsubscribe = subscribeToExternalOpenFailures(listener)
    mockOpenLocalFile.mockResolvedValueOnce(undefined)

    await openLocalFileOrReport('/vault/attachments/report.pdf', '/vault')

    unsubscribe()
    expect(mockOpenLocalFile).toHaveBeenCalledWith('/vault/attachments/report.pdf', '/vault')
    expect(listener).not.toHaveBeenCalled()
  })

  it('catches a missing system opener and reports a file failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const listener = vi.fn()
    const unsubscribe = subscribeToExternalOpenFailures(listener)
    mockOpenLocalFile.mockRejectedValueOnce('No such file or directory (os error 2)')

    await expect(openLocalFileOrReport('/vault/attachments/report.pdf')).resolves.toBeUndefined()

    unsubscribe()
    expect(listener).toHaveBeenCalledWith({ target: 'file', copied: false })
  })
})
