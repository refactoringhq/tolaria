import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useScrollbarVisibility } from './useScrollbarVisibility'

const { stopWatching, watchScrollbarPaint } = vi.hoisted(() => {
  const stop = vi.fn()
  return { stopWatching: stop, watchScrollbarPaint: vi.fn(() => stop) }
})

vi.mock('../lib/scrollbarPaintWatcher', () => ({ watchScrollbarPaint }))

describe('useScrollbarVisibility', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-always-show-scrollbars')
    document.body.replaceChildren()
    vi.clearAllMocks()
  })

  it('repaints late-overflowing scroll areas only while the setting is on', () => {
    const { rerender, unmount } = renderHook(
      ({ alwaysShow }: { alwaysShow: boolean }) => useScrollbarVisibility(alwaysShow, 'light'),
      { initialProps: { alwaysShow: false } },
    )
    expect(watchScrollbarPaint).not.toHaveBeenCalled()

    rerender({ alwaysShow: true })
    expect(watchScrollbarPaint).toHaveBeenCalledWith(document)

    rerender({ alwaysShow: true })
    expect(watchScrollbarPaint).toHaveBeenCalledTimes(1)

    rerender({ alwaysShow: false })
    expect(stopWatching).toHaveBeenCalledTimes(1)

    rerender({ alwaysShow: true })
    unmount()
    expect(stopWatching).toHaveBeenCalledTimes(2)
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
