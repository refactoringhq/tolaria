import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
    expect(applyScrollbarVisibility(document, true)).toBe(true)
    expect(document.documentElement).toHaveAttribute('data-always-show-scrollbars', 'true')
    expect(applyScrollbarVisibility(document, true)).toBe(false)

    expect(applyScrollbarVisibility(document, false)).toBe(true)
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')
  })

  it('rebuilds existing scroll containers when the setting changes so WebKit restyles their scrollbars', () => {
    const scroller = document.createElement('div')
    scroller.setAttribute('style', 'overflow-y: auto; height: 10px;')
    const plain = document.createElement('div')
    document.body.append(scroller, plain)
    const scrollerStyle = vi.spyOn(scroller.style, 'setProperty')
    const plainStyle = vi.spyOn(plain.style, 'setProperty')

    applyScrollbarVisibility(document, true)
    expect(scrollerStyle).toHaveBeenCalledWith('overflow', 'hidden', 'important')
    expect(plainStyle).not.toHaveBeenCalled()
    expect(scroller).toHaveAttribute('style', 'overflow-y: auto; height: 10px;')
    expect(plain).not.toHaveAttribute('style')

    scrollerStyle.mockClear()
    applyScrollbarVisibility(document, true)
    expect(scrollerStyle).not.toHaveBeenCalled()

    applyScrollbarVisibility(document, false)
    expect(scrollerStyle).toHaveBeenCalledWith('overflow', 'hidden', 'important')
    expect(scroller).toHaveAttribute('style', 'overflow-y: auto; height: 10px;')
    scroller.remove()
    plain.remove()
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
      /html\[data-always-show-scrollbars\]\s+body\.custom-window-chrome\s+\.app\s*\{[^}]*padding-right:\s*6px;/s,
    )
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\[data-slot="scroll-area-scrollbar"\]\s*\{[^}]*display:\s*flex;/s,
    )
  })

  it('mounts scroll area scrollbars whenever their content overflows', () => {
    expect(scrollAreaSource).toMatch(/type="auto"/)
  })
})
