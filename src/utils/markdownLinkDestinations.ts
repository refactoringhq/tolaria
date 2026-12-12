/**
 * Finds standard Markdown link destinations (`[label](path.md)`) in note
 * content with the same rules as the Rust save/scan parser (TOL-86): code is
 * skipped, images are ignored, and external URLs never count.
 */
import { markdownWithoutCode } from './markdownCodeStripping'
import { isEscapedAt, markdownDestinationPath, type MarkdownLinkPath } from './markdownLinkPath'

/** Candidate vault paths for one link, in the order the saved parser tries them. */
export type MarkdownLinkDestination = MarkdownLinkPath[]

interface ParsedDestination {
  angleBracketed: boolean
  end: number
  value: string
}

interface ScannedLink {
  destination: MarkdownLinkDestination
  resumeAt: number
}

function linkDestination(parsed: ParsedDestination): MarkdownLinkDestination {
  const candidates = [markdownDestinationPath(parsed.value, parsed.angleBracketed)]
  if (parsed.angleBracketed) candidates.push(markdownDestinationPath(parsed.value, false))
  return candidates.filter((candidate): candidate is MarkdownLinkPath => candidate !== null)
}

class MarkdownLinkScanner {
  private readonly text: string

  constructor(text: string) {
    this.text = text
  }

  nextLabelClose(from: number): number {
    return this.text.indexOf('](', from)
  }

  /** The link whose label closes at `close`; images are skipped whole, like the saved parser. */
  linkAt(close: number): ScannedLink {
    const notALink = { destination: [], resumeAt: close + 2 }
    const labelOpen = this.labelOpen(close)
    const parsed = labelOpen === null ? null : this.destination(close + 2)
    if (labelOpen === null || !parsed) return notALink
    if (this.text[labelOpen - 1] === '!') return { destination: [], resumeAt: parsed.end + 1 }
    return { ...notALink, destination: linkDestination(parsed) }
  }

  private labelOpen(close: number): number | null {
    const lineStart = this.text.lastIndexOf('\n', close - 1) + 1
    let depth = 0
    for (let index = close - 1; index >= lineStart; index -= 1) {
      const bracket = this.unescapedBracket(index)
      if (bracket === ']') depth += 1
      else if (bracket === '[' && depth === 0) return index
      else if (bracket === '[') depth -= 1
    }
    return null
  }

  private unescapedBracket(index: number): string | null {
    const character = this.text[index]
    const isBracket = character === '[' || character === ']'
    return isBracket && !isEscapedAt(this.text, index) ? character : null
  }

  private destination(start: number): ParsedDestination | null {
    if (this.text[start] === '<') return this.angleDestination(start)

    const close = this.unbracketedClose(start)
    if (close === null) return null
    const value = this.text.slice(start, close).trim().split(/\s+/)[0]
    return value ? { angleBracketed: false, end: close, value } : null
  }

  private angleDestination(start: number): ParsedDestination | null {
    const close = this.text.indexOf('>', start + 1)
    if (close < 0) return null
    return { angleBracketed: true, end: close + 1, value: this.text.slice(start + 1, close) }
  }

  private unbracketedClose(start: number): number | null {
    let depth = 0
    for (let index = start; index < this.text.length; index += 1) {
      const character = this.text[index]
      if (character === '\\') index += 1
      else if (character === '(') depth += 1
      else if (character !== ')') continue
      else if (depth === 0) return index
      else depth -= 1
    }
    return null
  }
}

/** Every non-image Markdown link destination in the content, as candidate vault paths. */
export function extractMarkdownLinkDestinations(content: string): MarkdownLinkDestination[] {
  const scanner = new MarkdownLinkScanner(markdownWithoutCode(content))
  const destinations: MarkdownLinkDestination[] = []
  for (let close = scanner.nextLabelClose(0); close >= 0;) {
    const link = scanner.linkAt(close)
    if (link.destination.length > 0) destinations.push(link.destination)
    close = scanner.nextLabelClose(link.resumeAt)
  }
  return destinations
}
