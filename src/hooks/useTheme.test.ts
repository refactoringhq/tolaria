import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useEditorTheme } from './useTheme'

function basePixels(value: string): number {
  return Number.parseFloat(value.slice(value.indexOf('(') + 1))
}

describe('useEditorTheme', () => {
  it('keeps inline code on the muted editor surface without exporting code block overrides', () => {
    const { result } = renderHook(() => useEditorTheme())

    expect(result.current.cssVars['--inline-styles-code-background-color']).toBe(
      'var(--bg-hover-subtle)'
    )
    expect(result.current.cssVars['--code-blocks-background-color']).toBeUndefined()
  })

  it('keeps h4 visually between body text and h3 while remaining bold', () => {
    const { result } = renderHook(() => useEditorTheme())

    const bodySize = basePixels(result.current.cssVars['--editor-font-size'])
    const h3Size = basePixels(result.current.cssVars['--headings-h3-font-size'])
    const h4Size = basePixels(result.current.cssVars['--headings-h4-font-size'])

    expect(h4Size).toBeGreaterThan(bodySize)
    expect(h4Size).toBeLessThan(h3Size)
    expect(result.current.cssVars['--headings-h4-font-weight']).toBe('600')
  })

  it('exports the default editor max width', () => {
    const { result } = renderHook(() => useEditorTheme())

    expect(result.current.cssVars['--editor-max-width']).toBe('820px')
  })

  it('lets the Settings editor font and size override the theme defaults', () => {
    const { result } = renderHook(() => useEditorTheme())

    expect(result.current.cssVars['--editor-font-family']).toMatch(/^var\(--editor-user-font-family, 'Inter'/)
    expect(result.current.cssVars['--editor-font-size']).toBe('calc(15px * var(--editor-font-scale, 1))')
    expect(result.current.cssVars['--headings-h1-font-size']).toBe('calc(32px * var(--editor-font-scale, 1))')
    expect(result.current.cssVars['--inline-styles-code-font-family']).not.toContain('--editor-user-font-family')
  })
})
