import { isTauri } from '../mock-tauri'
import { writeClipboardText } from './clipboardText'
import { reportExternalOpenFailure } from './externalOpenFailure'

type ExternalUrlCandidate = string
type AbsoluteFilePath = string

export type ExternalOpenResult = 'opened' | 'canceled' | 'failed' | 'invalid'

interface ExternalOpenOptions {
  /** Set to false when the caller shows its own fallback for a failed open. */
  reportFailure?: boolean
}

function parseHttpUrl(candidate: ExternalUrlCandidate): URL | null {
  try {
    const parsedUrl = new URL(candidate)
    return parsedUrl.protocol === 'http:' || parsedUrl.protocol === 'https:' ? parsedUrl : null
  } catch {
    return null
  }
}

function hasBareDomainHost(parsedUrl: URL): boolean {
  const dotIndex = parsedUrl.hostname.lastIndexOf('.')
  return dotIndex > 0 && dotIndex <= parsedUrl.hostname.length - 3
}

function startsWithHttpProtocol(url: ExternalUrlCandidate): boolean {
  const lowerUrl = url.toLowerCase()
  return lowerUrl.startsWith('http://') || lowerUrl.startsWith('https://')
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (!error || typeof error !== 'object') return ''

  const message = Reflect.get(error, 'message')
  return typeof message === 'string' ? message : ''
}

function isExternalOpenCanceledByUser(error: unknown): boolean {
  const message = getErrorMessage(error).toLowerCase()
  return message.includes('os error 1223') ||
    message.includes('operation was canceled by the user') ||
    message.includes('operation was cancelled by the user')
}

export function normalizeExternalUrl(value: ExternalUrlCandidate): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null

  for (const char of trimmed) {
    if (char.trim() === '') return null
  }

  if (parseHttpUrl(trimmed)) return trimmed
  if (!trimmed.includes('.')) return null

  const bareDomainCandidate = `https://${trimmed}`
  const parsedBareDomain = parseHttpUrl(bareDomainCandidate)
  if (!parsedBareDomain || !hasBareDomainHost(parsedBareDomain)) return null
  return bareDomainCandidate
}

export function isUrlValue(value: ExternalUrlCandidate): boolean {
  return normalizeExternalUrl(value) !== null
}

export function normalizeUrl(url: ExternalUrlCandidate): string {
  const normalized = normalizeExternalUrl(url)
  if (normalized) return normalized
  if (startsWithHttpProtocol(url)) return url
  return `https://${url}`
}

async function copyLinkAfterFailedOpen(url: ExternalUrlCandidate): Promise<boolean> {
  try {
    await writeClipboardText(url)
    return true
  } catch (error) {
    console.warn('[opener] Failed to copy link after failed open:', error)
    return false
  }
}

async function handleFailedOpen(url: ExternalUrlCandidate, error: unknown, options: ExternalOpenOptions): Promise<ExternalOpenResult> {
  if (isExternalOpenCanceledByUser(error)) return 'canceled'
  console.warn('[opener] Failed to open URL:', error)
  if (options.reportFailure === false) return 'failed'

  const copied = await copyLinkAfterFailedOpen(url)
  reportExternalOpenFailure({ target: 'link', copied })
  return 'failed'
}

/**
 * Open a URL in the system browser. Uses Tauri opener plugin in native mode, window.open in browser.
 * Never rejects: a failed open (e.g. no xdg-open on Linux) copies the link and tells the window to show a message.
 */
export async function openExternalUrl(url: ExternalUrlCandidate, options: ExternalOpenOptions = {}): Promise<ExternalOpenResult> {
  const normalized = normalizeExternalUrl(url)
  if (!normalized) return 'invalid'

  if (!isTauri()) {
    window.open(normalized, '_blank')
    return 'opened'
  }

  try {
    const { openUrl } = await import('@tauri-apps/plugin-opener')
    await openUrl(normalized)
    return 'opened'
  } catch (error) {
    return handleFailedOpen(normalized, error, options)
  }
}

/** Open a local file path with the system default app (e.g. TextEdit for .json). */
export async function openLocalFile(absolutePath: AbsoluteFilePath, vaultPath?: AbsoluteFilePath): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    const args: { path: string; vaultPath?: string } = { path: absolutePath }
    if (vaultPath) args.vaultPath = vaultPath
    await invoke('open_vault_file_external', args)
  }
}

/** Reveal a local file or folder in the system file manager. */
export async function revealLocalPath(absolutePath: AbsoluteFilePath): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke('reveal_path_in_file_manager', { path: absolutePath })
  }
}

/** Copy a local file or folder path to the system clipboard. */
export async function copyLocalPath(absolutePath: AbsoluteFilePath): Promise<void> {
  await writeClipboardText(absolutePath)
}
