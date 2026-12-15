import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEntryActions } from './useEntryActions'
import { makeEntry, makeTypeEntry } from './useEntryActions.testFixtures'

describe('sidebar entry ordering', () => {
  const updateEntry = vi.fn()
  const handleUpdateFrontmatter = vi.fn().mockResolvedValue(undefined)
  const handleDeleteProperty = vi.fn().mockResolvedValue(undefined)
  const setToastMessage = vi.fn()
  const onFrontmatterPersisted = vi.fn()
  const createTypeEntry = vi.fn()

  function setup(entries: ReturnType<typeof makeEntry>[]) {
    return renderHook(() => useEntryActions({
      entries,
      updateEntry,
      handleUpdateFrontmatter,
      handleDeleteProperty,
      setToastMessage,
      onFrontmatterPersisted,
      createTypeEntry,
    }))
  }

  beforeEach(() => {
    vi.clearAllMocks()
    handleUpdateFrontmatter.mockReset().mockResolvedValue(undefined)
    handleDeleteProperty.mockReset().mockResolvedValue(undefined)
  })

  async function expectOptimisticUpdate(reorder: () => Promise<void>, field: 'order' | 'favoriteIndex') {
    const changes: number[] = []
    updateEntry.mockImplementation((_path, patch) => {
      if (patch[field] !== undefined) changes.push(performance.now())
    })
    handleUpdateFrontmatter.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 150)))
    const started = performance.now()
    await act(async () => { await reorder() })
    const elapsed = Math.max(...changes) - started
    console.info(`[TOL-573] ${field} positions settled in ${elapsed.toFixed(1)} ms`)
    expect(changes).toHaveLength(2)
    expect(elapsed).toBeLessThanOrEqual(100)
  }

  it('updates type-section positions within 100ms while persistence is pending', async () => {
    const { result } = setup([makeTypeEntry('Note'), makeTypeEntry('Project')])
    await expectOptimisticUpdate(() => result.current.handleReorderSections([
      { typeName: 'Note', order: 1 }, { typeName: 'Project', order: 0 },
    ]), 'order')
  })

  it('restores type-section order and reports a failed write', async () => {
    handleUpdateFrontmatter.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disk full'))
    const { result } = setup([makeTypeEntry('Note', { order: 0 }), makeTypeEntry('Project', { order: 1 })])
    await act(async () => { await result.current.handleReorderSections([
      { typeName: 'Note', order: 1 }, { typeName: 'Project', order: 0 },
    ]) })
    expect(updateEntry).toHaveBeenCalledWith('/vault/note.md', { order: 0 })
    expect(updateEntry).toHaveBeenCalledWith('/vault/project.md', { order: 1 })
    expect(setToastMessage).toHaveBeenCalledWith('Failed to reorder type sections — rolled back')
  })

  it('reports a type-section rollback failure', async () => {
    handleUpdateFrontmatter.mockRejectedValueOnce(new Error('write failed'))
      .mockRejectedValueOnce(new Error('write failed'))
      .mockRejectedValueOnce(new Error('rollback failed'))
    const { result } = setup([makeTypeEntry('Note', { order: 0 })])
    await act(async () => { await result.current.handleReorderSections([{ typeName: 'Note', order: 1 }]) })
    expect(setToastMessage).toHaveBeenCalledWith('Could not restore the type section order. Check the order in your sidebar.')
  })

  it('updates favorite positions within 100ms while persistence is pending', async () => {
    const entries = ['/vault/a.md', '/vault/b.md'].map((path, favoriteIndex) => makeEntry({ path, favorite: true, favoriteIndex }))
    const { result } = setup(entries)
    await expectOptimisticUpdate(() => result.current.handleReorderFavorites(['/vault/b.md', '/vault/a.md']), 'favoriteIndex')
  })

  it('restores favorite order and reports a failed write', async () => {
    handleUpdateFrontmatter.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('disk full'))
    const entries = ['/vault/a.md', '/vault/b.md'].map((path, favoriteIndex) => makeEntry({ path, favorite: true, favoriteIndex }))
    const { result } = setup(entries)
    await act(async () => { await result.current.handleReorderFavorites(['/vault/b.md', '/vault/a.md']) })
    expect(updateEntry).toHaveBeenCalledWith('/vault/a.md', { favoriteIndex: 0 })
    expect(updateEntry).toHaveBeenCalledWith('/vault/b.md', { favoriteIndex: 1 })
    expect(setToastMessage).toHaveBeenCalledWith('Failed to reorder favorites — rolled back')
  })

  it('reports a favorite rollback failure', async () => {
    handleUpdateFrontmatter.mockRejectedValueOnce(new Error('write failed'))
      .mockRejectedValueOnce(new Error('write failed'))
      .mockRejectedValueOnce(new Error('rollback failed'))
    const { result } = setup([makeEntry({ path: '/vault/a.md', favorite: true, favoriteIndex: 0 })])
    await act(async () => { await result.current.handleReorderFavorites(['/vault/a.md', '/vault/b.md']) })
    expect(setToastMessage).toHaveBeenCalledWith('Could not restore the favorites order. Check your sidebar.')
  })
})
