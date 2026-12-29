import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { richEditorFileUrlResolver } from './richEditorFileUrl'

const resolveRemoteAttachmentUrl = vi.hoisted(() => vi.fn(async (url: string) => `blob:${url}`))
vi.mock('../lib/remoteAttachments', () => ({ resolveRemoteAttachmentUrl }))

const target = window as { TOLARIA_REMOTE_URL?: string; TOLARIA_REMOTE_TOKEN?: string }

beforeEach(() => {
  target.TOLARIA_REMOTE_URL = 'https://vault.example'
  target.TOLARIA_REMOTE_TOKEN = 'token-for-tests'
})

afterEach(() => {
  delete target.TOLARIA_REMOTE_URL
  delete target.TOLARIA_REMOTE_TOKEN
  resolveRemoteAttachmentUrl.mockReset().mockImplementation(async (url) => `blob:${url}`)
})

describe('the rich editor file URL resolver', () => {
  it('is absent without a remote, so desktop URLs are shown directly', () => {
    delete target.TOLARIA_REMOTE_URL
    expect(richEditorFileUrlResolver()).toBeUndefined()
  })

  it('loads vault attachments through the remote', async () => {
    const resolve = richEditorFileUrlResolver()
    await expect(resolve?.('attachments/a.png')).resolves.toBe('blob:attachments/a.png')
    expect(resolveRemoteAttachmentUrl).toHaveBeenCalledWith('attachments/a.png')
  })

  it('answers for a picture that cannot be loaded with an address that shows nothing (TOL-659)', async () => {
    const resolve = richEditorFileUrlResolver()
    resolveRemoteAttachmentUrl.mockRejectedValue(new Error('404'))

    await expect(resolve?.('attachments/a.png')).resolves.toBe('data:,')
    await expect(resolve?.('attachments/photo-without-an-ending')).resolves.toBe('data:,')
  })

  it('says that a PDF cannot be loaded, because its preview asks', async () => {
    const resolve = richEditorFileUrlResolver()
    resolveRemoteAttachmentUrl.mockRejectedValue(new Error('404'))

    await expect(resolve?.('attachments/plan.PDF')).rejects.toThrow('404')
  })

  it('shows other URLs without loading the attachment code', async () => {
    const resolve = richEditorFileUrlResolver()
    await expect(resolve?.('https://example.com/a.png')).resolves.toBe('https://example.com/a.png')
    await expect(resolve?.('attachments/../secret.md')).resolves.toBe('attachments/../secret.md')
    expect(resolveRemoteAttachmentUrl).not.toHaveBeenCalled()
  })
})
