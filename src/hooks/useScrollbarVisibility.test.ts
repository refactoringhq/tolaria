import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { useScrollbarVisibility } from './useScrollbarVisibility'

describe('useScrollbarVisibility', () => {
  afterEach(() => {
    document.documentElement.removeAttribute('data-always-show-scrollbars')
  })

  it('follows the saved setting without a restart', () => {
    const { rerender } = renderHook(
      ({ alwaysShow }: { alwaysShow: boolean | null }) => useScrollbarVisibility(alwaysShow),
      { initialProps: { alwaysShow: null } },
    )
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')

    rerender({ alwaysShow: true })
    expect(document.documentElement).toHaveAttribute('data-always-show-scrollbars', 'true')

    rerender({ alwaysShow: false })
    expect(document.documentElement).not.toHaveAttribute('data-always-show-scrollbars')
  })
})
