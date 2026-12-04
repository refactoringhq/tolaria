import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useEditorTypography } from './useEditorTypography'

const root = document.documentElement

describe('useEditorTypography', () => {
  afterEach(() => {
    root.style.removeProperty('--editor-user-font-family')
    root.style.removeProperty('--editor-font-scale')
  })

  it('follows the saved editor font and size without a restart', () => {
    const { rerender } = renderHook(
      ({ fontFamily, fontSize }: { fontFamily: string | null; fontSize: number | null }) =>
        useEditorTypography(fontFamily, fontSize),
      { initialProps: { fontFamily: null, fontSize: null } },
    )
    expect(root.style.getPropertyValue('--editor-user-font-family')).toBe('')

    rerender({ fontFamily: 'Georgia', fontSize: 18 })
    expect(root.style.getPropertyValue('--editor-user-font-family')).toMatch(/^"Georgia"/)
    expect(Number(root.style.getPropertyValue('--editor-font-scale'))).toBeCloseTo(1.2)

    rerender({ fontFamily: null, fontSize: null })
    expect(root.style.getPropertyValue('--editor-user-font-family')).toBe('')
    expect(root.style.getPropertyValue('--editor-font-scale')).toBe('')
  })
})
