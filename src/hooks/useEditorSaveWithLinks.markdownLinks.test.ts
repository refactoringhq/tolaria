import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { VaultEntry } from '../types'
import { publishMarkdownLinkVault } from '../utils/markdownNoteLinkTargets'
import { useEditorSaveWithLinks } from './useEditorSaveWithLinks'

const { saveConfigs } = vi.hoisted(() => ({
  saveConfigs: [] as Array<{ updateVaultContent: (path: string, content: string) => void }>,
}))

vi.mock('./useEditorSave', () => ({
  useEditorSave: vi.fn((config: { updateVaultContent: (path: string, content: string) => void }) => {
    saveConfigs.push(config)
    return { handleContentChange: vi.fn(), handleSave: vi.fn(), savePendingForPath: vi.fn() }
  }),
}))

function note(path: string): VaultEntry {
  return { path } as VaultEntry
}

function renderLiveLinks() {
  const updateEntry = vi.fn()
  const { result } = renderHook(() => useEditorSaveWithLinks({
    updateEntry,
    setTabs: vi.fn(),
    setToastMessage: vi.fn(),
    onAfterSave: vi.fn(),
  }))
  const type = (content: string) => {
    act(() => result.current.handleContentChange('/vault/a.md', content))
    act(() => { vi.runAllTimers() })
  }
  const save = (content: string) => {
    act(() => saveConfigs.at(-1)?.updateVaultContent('/vault/a.md', content))
    act(() => { vi.runAllTimers() })
  }
  const lastOutgoingLinks = () => updateEntry.mock.calls.map(([, patch]) => patch.outgoingLinks).filter(Boolean).at(-1)
  return { lastOutgoingLinks, save, type }
}

describe('live Markdown note links (TOL-557)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    saveConfigs.length = 0
    publishMarkdownLinkVault({
      defaultRoot: '/vault',
      entries: [note('/vault/a.md'), note('/vault/b.md'), note('/vault/sub/c.md')],
    })
  })

  afterEach(() => {
    publishMarkdownLinkVault(null)
    vi.useRealTimers()
  })

  it('adds and removes a typed Markdown link on the same idle sync as a wikilink', () => {
    const { lastOutgoingLinks, type } = renderLiveLinks()

    type('See [[b]]')
    expect(lastOutgoingLinks()).toEqual(['b'])
    type('See ')
    expect(lastOutgoingLinks()).toEqual([])
    type('See [B](b.md) and [C](sub/c.md#intro)')
    expect(lastOutgoingLinks()).toEqual(['b', 'sub/c'])
    type('See ')
    expect(lastOutgoingLinks()).toEqual([])
  })

  it('never counts images, missing notes or external links', () => {
    const { lastOutgoingLinks, type } = renderLiveLinks()

    type('![x](b.md) [gone](missing.md) [site](https://example.com/b.md) [[sub/c]]')

    expect(lastOutgoingLinks()).toEqual(['sub/c'])
  })

  it('ignores Markdown links in frontmatter, like the vault scan', () => {
    const { lastOutgoingLinks, type } = renderLiveLinks()

    type('---\nsource: "[B](b.md)"\n---\nBody [C](sub/c.md)')

    expect(lastOutgoingLinks()).toEqual(['sub/c'])
  })

  it('keeps Markdown links in Backlinks after the note saves', () => {
    const { lastOutgoingLinks, save } = renderLiveLinks()

    save('See [B](b.md)')

    expect(lastOutgoingLinks()).toEqual(['b'])
  })

  it('drops Markdown links while no vault is open', () => {
    publishMarkdownLinkVault(null)
    const { lastOutgoingLinks, type } = renderLiveLinks()

    type('See [B](b.md) [[c]]')

    expect(lastOutgoingLinks()).toEqual(['c'])
  })
})
