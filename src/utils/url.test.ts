import { afterEach, describe, expect, it, vi } from 'vitest'
import { invoke } from '@tauri-apps/api/core'
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener'
import {
  copyLocalPath,
  isUrlValue,
  normalizeExternalUrl,
  openExternalUrl,
  openLocalFile,
  revealLocalPath,
} from './url'
import { subscribeToExternalOpenFailures, type ExternalOpenFailure } from './externalOpenFailure'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

const originalClipboard = navigator.clipboard

function setClipboard(writeText: (value: string) => Promise<void>) {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  })
}

describe('normalizeExternalUrl', () => {
  it('keeps valid http URLs and normalizes bare domains', () => {
    expect(normalizeExternalUrl('https://example.com')).toBe('https://example.com')
    expect(normalizeExternalUrl('https://example.com/docs')).toBe('https://example.com/docs')
    expect(normalizeExternalUrl('example.com/docs')).toBe('https://example.com/docs')
  })

  it('rejects pure numeric values instead of treating them as bare domains', () => {
    expect(normalizeExternalUrl('2026')).toBeNull()
    expect(normalizeExternalUrl('0')).toBeNull()
    expect(isUrlValue('2026')).toBe(false)
  })

  it('rejects malformed or unsupported URLs', () => {
    expect(normalizeExternalUrl('https://exa mple.com')).toBeNull()
    expect(normalizeExternalUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeExternalUrl('not a url')).toBeNull()
  })
})

describe('openExternalUrl', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does not ask the browser to open malformed URLs', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)

    await openExternalUrl('https://exa mple.com')

    expect(open).not.toHaveBeenCalled()
  })

  it('treats Windows user-canceled opener dialogs as a benign no-op', async () => {
    vi.stubGlobal('isTauri', true)
    vi.mocked(openUrl).mockRejectedValueOnce(new Error('The operation was canceled by the user. (os error 1223)'))

    await expect(openExternalUrl('https://example.com')).resolves.toBe('canceled')

    expect(openUrl).toHaveBeenCalledWith('https://example.com')
  })

  it('catches a missing Linux opener, copies the link and announces the failure (TOL-538)', async () => {
    vi.stubGlobal('isTauri', true)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard(writeText)
    const failures: ExternalOpenFailure[] = []
    const unsubscribe = subscribeToExternalOpenFailures((failure) => failures.push(failure))
    vi.mocked(openUrl).mockRejectedValueOnce('No such file or directory (os error 2)')

    await expect(openExternalUrl('https://example.com')).resolves.toBe('failed')

    unsubscribe()
    expect(writeText).toHaveBeenCalledWith('https://example.com')
    expect(failures).toEqual([{ target: 'link', copied: true }])
  })

  it('still announces the failure when the link cannot be copied', async () => {
    vi.stubGlobal('isTauri', true)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    setClipboard(vi.fn().mockRejectedValue(new Error('denied')))
    vi.mocked(invoke).mockRejectedValueOnce(new Error('no native clipboard'))
    const failures: ExternalOpenFailure[] = []
    const unsubscribe = subscribeToExternalOpenFailures((failure) => failures.push(failure))
    vi.mocked(openUrl).mockRejectedValueOnce(new Error('failed to open default browser'))

    await expect(openExternalUrl('https://example.com')).resolves.toBe('failed')

    unsubscribe()
    expect(failures).toEqual([{ target: 'link', copied: false }])
  })

  it('lets a caller with its own fallback skip the shared failure message', async () => {
    vi.stubGlobal('isTauri', true)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const listener = vi.fn()
    const unsubscribe = subscribeToExternalOpenFailures(listener)
    vi.mocked(openUrl).mockRejectedValueOnce(new Error('failed to open default browser'))

    await expect(openExternalUrl('https://example.com', { reportFailure: false })).resolves.toBe('failed')

    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
  })
})

describe('local file actions', () => {
  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: originalClipboard,
    })
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('opens local paths through the vault-scoped backend command', async () => {
    vi.stubGlobal('isTauri', true)

    await openLocalFile('/vault/attachments/report.pdf', '/vault')

    expect(invoke).toHaveBeenCalledWith('open_vault_file_external', {
      path: '/vault/attachments/report.pdf',
      vaultPath: '/vault',
    })
  })

  it('reveals local paths through the app-owned file-manager command', async () => {
    vi.stubGlobal('isTauri', true)

    await revealLocalPath('/vault/notes/project.md')

    expect(invoke).toHaveBeenCalledWith('reveal_path_in_file_manager', {
      path: '/vault/notes/project.md',
    })
    expect(revealItemInDir).not.toHaveBeenCalled()
  })

  it('copies local paths to the clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    setClipboard(writeText)

    await copyLocalPath('/vault/Folder With Spaces/项目.md')

    expect(writeText).toHaveBeenCalledWith('/vault/Folder With Spaces/项目.md')
  })

  it('falls back to the native clipboard command when Web Clipboard copy is denied in Tauri', async () => {
    vi.stubGlobal('isTauri', true)
    const writeText = vi.fn().mockRejectedValue(new DOMException(
      'The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.',
      'NotAllowedError',
    ))
    setClipboard(writeText)
    vi.mocked(invoke).mockResolvedValueOnce(null)

    await copyLocalPath('/vault/Folder With Spaces/项目.md')

    expect(writeText).toHaveBeenCalledWith('/vault/Folder With Spaces/项目.md')
    expect(invoke).toHaveBeenCalledWith('copy_text_to_clipboard', {
      text: '/vault/Folder With Spaces/项目.md',
    })
  })
})
