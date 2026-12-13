import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import type { VaultEntry } from '../types'
import { publishedMarkdownLinkVault } from '../utils/markdownNoteLinkTargets'
import { useMarkdownLinkVault } from './useMarkdownLinkVault'

describe('useMarkdownLinkVault', () => {
  it('publishes the latest vault notes and clears them on unmount', () => {
    const first = [{ path: '/vault/a.md' }] as VaultEntry[]
    const second = [...first, { path: '/vault/b.md' }] as VaultEntry[]
    const { rerender, unmount } = renderHook(({ entries }) => useMarkdownLinkVault(entries, '/vault'), {
      initialProps: { entries: first },
    })
    expect(publishedMarkdownLinkVault()).toEqual({ defaultRoot: '/vault', entries: first })

    rerender({ entries: second })
    expect(publishedMarkdownLinkVault()?.entries).toBe(second)

    unmount()
    expect(publishedMarkdownLinkVault()).toBeNull()
  })
})
