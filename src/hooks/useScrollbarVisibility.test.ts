import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScrollbarVisibility } from './useScrollbarVisibility'

describe('useScrollbarVisibility', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-always-show-scrollbars')
    document.body.replaceChildren()
  })

  it('follows the saved setting without a restart', () => {
    const { rerender } = renderHook(
      ({ alwaysShow }: { alwaysShow: boolean | null }) => useScrollbarVisibility(alwaysShow, 'light'),
      { initialProps: { alwaysShow: null } },
    )
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')

    rerender({ alwaysShow: true })
    expect(document.documentElement).toHaveAttribute('data-always-show-scrollbars', 'true')

    rerender({ alwaysShow: false })
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')
  })

  it('rebuilds visible scrollbars when the theme changes, and only while the setting is on', () => {
    const scroller = document.createElement('div')
    scroller.style.overflowY = 'auto'
    document.body.append(scroller)
    const setProperty = vi.spyOn(scroller.style, 'setProperty')
    const rebuildCount = () => setProperty.mock.calls
      .filter(([name, value, priority]) => name === 'overflow' && value === 'hidden' && priority === 'important')
      .length

    const { rerender } = renderHook(
      ({ alwaysShow, themeKey }: { alwaysShow: boolean; themeKey: string }) => useScrollbarVisibility(alwaysShow, themeKey),
      { initialProps: { alwaysShow: false, themeKey: 'light:light' } },
    )
    rerender({ alwaysShow: false, themeKey: 'dark:dark' })
    expect(rebuildCount()).toBe(0)

    rerender({ alwaysShow: true, themeKey: 'dark:dark' })
    expect(rebuildCount()).toBe(1)

    rerender({ alwaysShow: true, themeKey: 'hybrid:light' })
    expect(rebuildCount()).toBe(2)
  })
})
