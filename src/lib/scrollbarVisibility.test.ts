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
      /html\[data-always-show-scrollbars\]\s+\*:not\(\[data-radix-scroll-area-viewport\]\)::-webkit-scrollbar\s*\{[^}]*display:\s*block;[^}]*width:\s*var\(--scrollbar-size\);[^}]*height:\s*var\(--scrollbar-size\);/s,
    )
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+body\.custom-window-chrome\s+\.app\s*\{[^}]*padding-right:\s*6px;/s,
    )
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\[data-slot="scroll-area-scrollbar"\]\s*\{[^}]*display:\s*flex;/s,
    )
  })

  it('draws always-on scrollbars itself instead of the native overlay scrollbars that fade out', () => {
    // A standard scrollbar-width or scrollbar-color makes WebKit ignore ::-webkit-scrollbar and fall back
    // to native overlay scrollbars, which WebKitGTK and macOS hide a few seconds after the last scroll.
    const alwaysOnRule = indexCss.match(
      /html\[data-always-show-scrollbars\]\s+\*:not\(\[data-radix-scroll-area-viewport\]\)\s*\{([^}]*)\}/s,
    )
    expect(alwaysOnRule?.[1]).toMatch(/scrollbar-width:\s*auto;/)
    expect(alwaysOnRule?.[1]).toMatch(/scrollbar-color:\s*auto;/)
  })

  it('lifts the resting thumb one step on dark surfaces, where the editor thumb token matches the editor background', () => {
    const darkThumbRule = indexCss.match(
      /html\[data-always-show-scrollbars\]\.dark \*::-webkit-scrollbar-thumb,\s*html\[data-always-show-scrollbars\] :is\(\[data-theme="dark"\], \[data-theme="dark"\] \*\)::-webkit-scrollbar-thumb\s*\{([^}]*)\}/s,
    )
    expect(darkThumbRule?.[1]).toMatch(/background:\s*var\(--scrollbar-thumb-hover\);/)
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\.dark \*::-webkit-scrollbar-thumb:hover,\s*html\[data-always-show-scrollbars\] :is\(\[data-theme="dark"\], \[data-theme="dark"\] \*\)::-webkit-scrollbar-thumb:hover\s*\{[^}]*background:\s*var\(--scrollbar-thumb-active\);/s,
    )
  })

  it('moves panel-edge resize handles off the scrollbar they would otherwise cover', () => {
    expect(indexCss).toMatch(
      /html\[data-always-show-scrollbars\]\s+\[data-panel-resize-handle="edge"\]\s*\{[^}]*transform:\s*translateX\(100%\);/s,
    )
  })

  it('mounts scroll area scrollbars whenever their content overflows', () => {
    expect(scrollAreaSource).toMatch(/type="auto"/)
  })
})
