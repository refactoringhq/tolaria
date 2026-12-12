/**
 * Removes Markdown code (fenced blocks, indented blocks and inline spans) the
 * same way the Rust save/scan parser does before it looks for note links.
 */

const INDENTED_CODE = /^(?: {4}|\t)[^\n]*(?:\n|$)/gm
const INLINE_CODE = /`+[\s\S]*?`+/g
const LINES_WITH_ENDINGS = /[^\n]*\n|[^\n]+$/g

interface FenceMarker {
  character: string
  length: number
}

class FenceLine {
  readonly indentation: number
  readonly rest: string

  constructor(raw: string) {
    const text = raw.replace(/[\r\n]+$/, '')
    this.rest = text.replace(/^ +/, '')
    this.indentation = text.length - this.rest.length
  }

  private markerRun(character: string): number {
    let length = 0
    while (this.rest.charAt(length) === character) length += 1
    return length
  }

  opening(): FenceMarker | null {
    const character = this.rest[0]
    if (this.indentation > 3 || (character !== '`' && character !== '~')) return null

    const length = this.markerRun(character)
    const hasBacktickInfo = character === '`' && this.rest.slice(length).includes('`')
    return length >= 3 && !hasBacktickInfo ? { character, length } : null
  }

  closes(fence: FenceMarker): boolean {
    const length = this.markerRun(fence.character)
    return this.indentation <= 3 && length >= fence.length && this.rest.slice(length).trim() === ''
  }
}

function withoutFencedCode(content: string): string {
  let output = ''
  let fence: FenceMarker | null = null
  for (const raw of content.match(LINES_WITH_ENDINGS) ?? []) {
    const line = new FenceLine(raw)
    if (fence) {
      if (line.closes(fence)) fence = null
      continue
    }
    fence = line.opening()
    if (!fence) output += raw
  }
  return output
}

/** Note content with every kind of Markdown code removed; an unclosed fence runs to the end. */
export function markdownWithoutCode(content: string): string {
  return withoutFencedCode(content).replace(INDENTED_CODE, '').replace(INLINE_CODE, '')
}
