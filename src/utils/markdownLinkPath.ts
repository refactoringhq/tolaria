/**
 * Destination-to-path rules for standard Markdown note links, mirroring the
 * Rust save/scan parser (`markdown_resolution.rs`) so live Backlinks agree
 * with the saved result.
 */

const MARKDOWN_PATH_ESCAPES = '\\`*_{}[]<>()#+-.!|?'
const URI_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*$/
const WINDOWS_DRIVE_PATH = /^[A-Za-z]:[/\\]/
const PERCENT_BYTE = /^[0-9A-Fa-f]{2}$/

export interface MarkdownLinkPath {
  path: string
  rootRelative: boolean
}

export function isEscapedAt(text: string, index: number): boolean {
  let backslashes = 0
  for (let cursor = index - 1; cursor >= 0 && text.charAt(cursor) === '\\'; cursor -= 1) backslashes += 1
  return backslashes % 2 === 1
}

function withoutUnescapedQueryOrFragment(raw: string): string {
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw.charAt(index)
    if ((character === '#' || character === '?') && !isEscapedAt(raw, index)) return raw.slice(0, index)
  }
  return raw
}

function hasUriScheme(path: string): boolean {
  const firstSegment = path.split('/')[0]
  const colon = firstSegment.indexOf(':')
  return colon >= 0 && URI_SCHEME.test(firstSegment.slice(0, colon))
}

function isExternalTarget(path: string): boolean {
  return path === '' || path.startsWith('//') || WINDOWS_DRIVE_PATH.test(path) || hasUriScheme(path)
}

function unescapeMarkdownPath(path: string): string {
  let result = ''
  for (let index = 0; index < path.length; index += 1) {
    const character = path.charAt(index)
    const next = path.charAt(index + 1)
    if (character !== '\\' || next === '') {
      result += character
      continue
    }
    result += MARKDOWN_PATH_ESCAPES.includes(next) ? next : `\\${next}`
    index += 1
  }
  return result
}

function percentDecodedBytes(value: string): number[] {
  const bytes = [...new TextEncoder().encode(value)]
  const decoded: number[] = []
  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes.at(index) ?? 0
    const hex = String.fromCharCode(bytes.at(index + 1) ?? 0, bytes.at(index + 2) ?? 0)
    if (byte === 0x25 && PERCENT_BYTE.test(hex)) {
      decoded.push(Number.parseInt(hex, 16))
      index += 2
    } else {
      decoded.push(byte)
    }
  }
  return decoded
}

function percentDecode(value: string): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(percentDecodedBytes(value)))
  } catch {
    return null
  }
}

/** The vault path a Markdown destination names, or null for external or undecodable targets. */
export function markdownDestinationPath(destination: string, angleBracketed: boolean): MarkdownLinkPath | null {
  const path = angleBracketed ? destination : withoutUnescapedQueryOrFragment(destination)
  if (isExternalTarget(path)) return null

  const decoded = percentDecode(unescapeMarkdownPath(path))
  return decoded === null ? null : { path: decoded, rootRelative: path.startsWith('/') }
}
