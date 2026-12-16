import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SidebarSelection, ViewFile } from '../types'
import { useSavedViewOrdering } from './useSavedViewOrdering'

const mockInvokeFn = vi.fn()

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => mockInvokeFn(...args),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => false,
  mockInvoke: (...args: unknown[]) => mockInvokeFn(...args),
}))

function makeView(filename: string, name: string, order: number): ViewFile {
  return {
    filename,
    definition: {
      name,
      icon: null,
      color: null,
      order,
      sort: null,
      filters: { all: [] },
    },
  }
}

function renderOrdering(selection: SidebarSelection = { kind: 'view', filename: 'beta.yml' }) {
  const reloadViews = vi.fn().mockResolvedValue([])
  const loadModifiedFiles = vi.fn().mockResolvedValue(undefined)
  const onToast = vi.fn()
  const views = [
    makeView('alpha.yml', 'Alpha', 0),
    makeView('beta.yml', 'Beta', 1),
    makeView('gamma.yml', 'Gamma', 2),
  ]
  const hook = renderHook(() => useSavedViewOrdering({
    views,
    selection,
    vaultPath: '/vault',
    reloadViews,
    loadModifiedFiles,
    onToast,
  }))

  return { ...hook, reloadViews, loadModifiedFiles, onToast }
}

describe('useSavedViewOrdering', () => {
  beforeEach(() => {
    mockInvokeFn.mockReset()
    mockInvokeFn.mockResolvedValue(null)
  })

  it('persists a dense order when moving a saved view', async () => {
    const { result, reloadViews, loadModifiedFiles, onToast } = renderOrdering()

    await act(async () => {
      await result.current.onMoveView('beta.yml', 'up')
    })

    expect(mockInvokeFn).toHaveBeenCalledWith('save_view_cmd', {
      vaultPath: '/vault',
      filename: 'beta.yml',
      definition: expect.objectContaining({ name: 'Beta', order: 0 }),
    })
    expect(mockInvokeFn).toHaveBeenCalledWith('save_view_cmd', {
      vaultPath: '/vault',
      filename: 'alpha.yml',
      definition: expect.objectContaining({ name: 'Alpha', order: 1 }),
    })
    expect(reloadViews).toHaveBeenCalledOnce()
    expect(loadModifiedFiles).toHaveBeenCalledOnce()
    expect(onToast).toHaveBeenCalledWith('Views reordered')
  })

  it('shows the new order within 100ms while saved-view writes are pending', async () => {
    mockInvokeFn.mockImplementation(() => new Promise<void>((resolve) => { setTimeout(resolve, 150) }))
    const { result } = renderOrdering()
    let startedAt = 0
    let reorder!: Promise<void>

    act(() => {
      startedAt = performance.now()
      reorder = result.current.onMoveView('beta.yml', 'down')
    })

    expect(result.current.orderedViews.map(({ filename }) => filename)).toEqual([
      'alpha.yml', 'gamma.yml', 'beta.yml',
    ])
    expect(performance.now() - startedAt).toBeLessThanOrEqual(100)
    await act(async () => { await reorder })
  })

  it('restores saved-view order and reports a failed write', async () => {
    mockInvokeFn.mockRejectedValueOnce(new Error('write failed')).mockResolvedValue(null)
    const { result, onToast } = renderOrdering()

    await act(async () => { await result.current.onMoveView('beta.yml', 'down') })

    expect(result.current.orderedViews.map(({ filename }) => filename)).toEqual([
      'alpha.yml', 'beta.yml', 'gamma.yml',
    ])
    expect(mockInvokeFn).toHaveBeenCalledTimes(6)
    expect(onToast).toHaveBeenCalledWith('Failed to reorder saved views — rolled back')
  })

  it('settles each saved-view write before starting the next write or rollback', async () => {
    const storedOrder = new Map([['alpha.yml', 0], ['beta.yml', 1], ['gamma.yml', 2]])
    let activeWrites = 0
    let maximumActiveWrites = 0
    let writeIndex = 0
    let releaseFirstWrite!: () => void
    const firstWrite = new Promise<void>((resolve) => { releaseFirstWrite = resolve })
    mockInvokeFn.mockImplementation(async (_command: string, args: { filename: string; definition: { order: number } }) => {
      const currentWrite = writeIndex
      writeIndex += 1
      activeWrites += 1
      maximumActiveWrites = Math.max(maximumActiveWrites, activeWrites)
      try {
        if (currentWrite === 0) await firstWrite
        if (currentWrite === 1) throw new Error('initial write failed')
        storedOrder.set(args.filename, args.definition.order)
      } finally {
        activeWrites -= 1
      }
    })
    const { result, onToast } = renderOrdering()
    let reorder!: Promise<void>

    act(() => { reorder = result.current.onMoveView('beta.yml', 'down') })
    await act(async () => { await Promise.resolve() })

    const callsWhileFirstWriteIsPending = mockInvokeFn.mock.calls.length
    releaseFirstWrite()
    await act(async () => { await reorder })

    expect(callsWhileFirstWriteIsPending).toBe(1)
    expect(maximumActiveWrites).toBe(1)
    expect([...storedOrder.entries()].filter(([filename]) => filename.endsWith('.yml'))).toEqual([
      ['alpha.yml', 0], ['beta.yml', 1], ['gamma.yml', 2],
    ])
    expect(onToast).toHaveBeenCalledWith('Failed to reorder saved views — rolled back')
  })

  it.each(['view refresh', 'modified-file refresh'] as const)(
    'rolls back persisted order when %s rejects', async (failingRefresh) => {
      const reloadViews = vi.fn().mockImplementation(failingRefresh === 'view refresh'
        ? () => Promise.reject(new Error('refresh failed'))
        : () => Promise.resolve([]))
      const loadModifiedFiles = vi.fn().mockImplementation(failingRefresh === 'modified-file refresh'
        ? () => Promise.reject(new Error('modified-file refresh failed'))
        : () => Promise.resolve())
      const onToast = vi.fn()
      const hook = renderHook(() => useSavedViewOrdering({
        views: [makeView('alpha.yml', 'Alpha', 0), makeView('beta.yml', 'Beta', 1), makeView('gamma.yml', 'Gamma', 2)],
        selection: { kind: 'view', filename: 'beta.yml' },
        vaultPath: '/vault',
        reloadViews,
        loadModifiedFiles,
        onToast,
      }))

      await act(async () => { await hook.result.current.onMoveView('beta.yml', 'down') })

      expect(mockInvokeFn).toHaveBeenCalledTimes(6)
      expect(reloadViews).toHaveBeenCalledTimes(2)
      expect(hook.result.current.orderedViews.map(({ filename }) => filename)).toEqual([
        'alpha.yml', 'beta.yml', 'gamma.yml',
      ])
      expect(onToast).toHaveBeenCalledWith('Failed to reorder saved views — rolled back')
    },
  )

  it('reloads persisted views and reports when restoring a failed reorder also fails', async () => {
    const previousViews = [
      makeView('alpha.yml', 'Alpha', 0),
      makeView('beta.yml', 'Beta', 1),
      makeView('gamma.yml', 'Gamma', 2),
    ]
    const persistedViews = [
      makeView('gamma.yml', 'Gamma', 0),
      makeView('alpha.yml', 'Alpha', 1),
      makeView('beta.yml', 'Beta', 2),
    ]
    const reloadViews = vi.fn().mockResolvedValue(persistedViews)
    const onToast = vi.fn()
    mockInvokeFn
      .mockRejectedValueOnce(new Error('initial write failed'))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('rollback write failed'))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
    const hook = renderHook(({ views }) => useSavedViewOrdering({
      views,
      selection: { kind: 'view', filename: 'beta.yml' },
      vaultPath: '/vault',
      reloadViews,
      loadModifiedFiles: vi.fn().mockResolvedValue(undefined),
      onToast,
    }), { initialProps: { views: previousViews } })

    await act(async () => { await hook.result.current.onMoveView('beta.yml', 'down') })

    expect(reloadViews).toHaveBeenCalledOnce()
    expect(onToast).toHaveBeenCalledWith(
      'Could not restore the saved view order. Check the order and try again.',
    )
    hook.rerender({ views: persistedViews })
    expect(hook.result.current.orderedViews.map(({ filename }) => filename)).toEqual([
      'gamma.yml', 'alpha.yml', 'beta.yml',
    ])
  })

  it('exposes command state for the selected saved view', () => {
    const { result } = renderOrdering()

    expect(result.current.selectedViewName).toBe('Beta')
    expect(result.current.selectedViewFilename).toBe('beta.yml')
    expect(result.current.canMoveSelectedViewUp).toBe(true)
    expect(result.current.canMoveSelectedViewDown).toBe(true)
  })

  it('ignores invalid drag orders without writing view files', async () => {
    const { result, reloadViews } = renderOrdering()

    await act(async () => {
      await result.current.onReorderViews(['alpha.yml', 'alpha.yml', 'gamma.yml'])
    })

    expect(mockInvokeFn).not.toHaveBeenCalled()
    expect(reloadViews).not.toHaveBeenCalled()
  })

  it('never writes a read-only .base View while reordering', async () => {
    const views = [makeView('alpha.yml', 'Alpha', 0), makeView('projects.base', 'projects', 1)]
    const { result } = renderHook(() => useSavedViewOrdering({
      views,
      selection: { kind: 'view', filename: 'alpha.yml' },
      vaultPath: '/vault',
      reloadViews: vi.fn().mockResolvedValue([]),
      loadModifiedFiles: vi.fn().mockResolvedValue(undefined),
      onToast: vi.fn(),
    }))

    await act(async () => {
      await result.current.onReorderViews(['projects.base', 'alpha.yml'])
    })

    expect(mockInvokeFn).toHaveBeenCalledTimes(1)
    expect(mockInvokeFn).toHaveBeenCalledWith('save_view_cmd', expect.objectContaining({ filename: 'alpha.yml' }))
  })
})
