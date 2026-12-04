import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { applyScrollbarVisibility, isAlwaysShowScrollbarsEnabled } from './scrollbarVisibility'

const indexCss = readFileSync('src/index.css', 'utf8')
const scrollAreaSource = readFileSync('src/components/ui/scroll-area.tsx', 'utf8')

describe('scrollbar visibility preference', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-always-show-scrollbars')
  })

  it('is off unless the saved setting is explicitly on', () => {
    expect(isAlwaysShowScrollbarsEnabled(undefined)).toBe(false)
    expect(isAlwaysShowScrollbarsEnabled(null)).toBe(false)
    expect(isAlwaysShowScrollbarsEnabled(false)).toBe(false)
    expect(isAlwaysShowScrollbarsEnabled(true)).toBe(true)
  })

  it('marks the document only while the setting is on', () => {
    applyScrollbarVisibility(document, true)
    expect(document.documentElement).toHaveAttribute('data-always-show-scrollbars', 'true')

    applyScrollbarVisibility(document, false)
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')
  })

  it('keeps scrollbars hidden by default and reuses the note editor look when on', () => {
    expect(indexCss).toMatch(/\*::-webkit-scrollbar\s*\{\s*display:\s*none;/s)
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\*:not\(\[data-radix-scroll-area-viewport\]\)\s*\{[^}]*scrollbar-width:\s*thin;[^}]*scrollbar-color:\s*var\(--scrollbar-thumb\) var\(--scrollbar-track\);/s,
    )
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\*:not\(\[data-radix-scroll-area-viewport\]\)::-webkit-scrollbar\s*\{[^}]*display:\s*block;[^}]*width:\s*var\(--scrollbar-size\);[^}]*height:\s*var\(--scrollbar-size\);/s,
    )
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\[data-slot="scroll-area-scrollbar"\]\s*\{[^}]*display:\s*flex;/s,
    )
  })

  it('mounts scroll area scrollbars whenever their content overflows', () => {
    expect(scrollAreaSource).toMatch(/type="auto"/)
  })
})
