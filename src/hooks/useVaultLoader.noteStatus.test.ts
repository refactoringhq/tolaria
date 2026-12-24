import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { VaultEntry, ModifiedFile } from '../types'
import { useVaultLoader, resolveNoteStatus } from './useVaultLoader'
import {
  backendInvokeFn,
  buildVaultLoaderMock,
  mockEntries,
  renderVaultLoader,
  resetVaultLoaderBackend,
  tauriMockState,
  waitForModifiedFiles,
} from './useVaultLoader.testFixtures'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => tauriMockState.isTauri,
  mockInvoke: (cmd: string, args?: Record<string, unknown>) => backendInvokeFn(cmd, args),
}))

describe('useVaultLoader', () => {
  beforeEach(() => {
    resetVaultLoaderBackend()
  })

  describe('getNoteStatus', () => {
    it('returns modified for git-modified files', async () => {
      const { result } = renderHook(() => useVaultLoader('/vault'))

      await waitFor(() => {
        expect(result.current.modifiedFiles).toHaveLength(1)
      })

      expect(result.current.getNoteStatus('/vault/note/hello.md')).toBe('modified')
      expect(result.current.getNoteStatus('/vault/note/other.md')).toBe('clean')
    })

    it('returns new for freshly added entries', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/brand-new.md', filename: 'brand-new.md', title: 'Brand New' }

      act(() => { result.current.addEntry(newEntry) })

      expect(result.current.getNoteStatus('/vault/note/brand-new.md')).toBe('new')
    })

    it.each([
      {
        name: 'returns new for git-untracked files (saved but not committed)',
        path: '/vault/note/brand-new.md',
        relativePath: 'note/brand-new.md',
        status: 'untracked',
      },
      {
        name: 'returns new for git-added files (staged but not committed)',
        path: '/vault/note/staged.md',
        relativePath: 'note/staged.md',
        status: 'added',
      },
      {
        name: 'treats untracked files as new (green dot, not orange)',
        path: '/vault/note/hello.md',
        relativePath: 'note/hello.md',
        status: 'untracked',
      },
    ])('$name', async ({ path, relativePath, status }) => {
      backendInvokeFn.mockImplementation(buildVaultLoaderMock({
        modifiedFiles: [{ path, relativePath, status }],
      }))

      const { result } = renderHook(() => useVaultLoader('/vault'))

      await waitForModifiedFiles(result)

      expect(result.current.getNoteStatus(path)).toBe('new')
    })

    it('new status takes priority over git modified', async () => {
      // If a path is both new and in modifiedFiles, it should show as new
      backendInvokeFn.mockImplementation(buildVaultLoaderMock({
        modifiedFiles: [
          { path: '/vault/note/new.md', relativePath: 'note/new.md', status: 'modified' },
        ],
      }))

      const { result } = renderHook(() => useVaultLoader('/vault'))

      await waitFor(() => {
        expect(result.current.modifiedFiles).toHaveLength(1)
      })

      const newEntry: VaultEntry = {
        ...mockEntries[0],
        path: '/vault/note/new.md',
        filename: 'new.md',
        title: 'New',
      }

      act(() => {
        result.current.addEntry(newEntry)
      })

      expect(result.current.getNoteStatus('/vault/note/new.md')).toBe('new')
    })

    it('returns unsaved for paths in unsavedPaths', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/draft.md', filename: 'draft.md', title: 'Draft' }

      act(() => {
        result.current.addEntry(newEntry)
        result.current.trackUnsaved('/vault/note/draft.md')
      })

      expect(result.current.getNoteStatus('/vault/note/draft.md')).toBe('unsaved')
    })

    it('unsaved has higher priority than new', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/draft.md', filename: 'draft.md', title: 'Draft' }

      act(() => {
        result.current.addEntry(newEntry)
        result.current.trackUnsaved('/vault/note/draft.md')
      })

      // addEntry also calls trackNew, so path is in both newPaths and unsavedPaths
      expect(result.current.getNoteStatus('/vault/note/draft.md')).toBe('unsaved')
    })

    it('clearUnsaved transitions from unsaved to new', async () => {
      const { result } = await renderVaultLoader()
      const newEntry: VaultEntry = { ...mockEntries[0], path: '/vault/note/draft.md', filename: 'draft.md', title: 'Draft' }

      act(() => {
        result.current.addEntry(newEntry)
        result.current.trackUnsaved('/vault/note/draft.md')
      })

      expect(result.current.getNoteStatus('/vault/note/draft.md')).toBe('unsaved')

      act(() => { result.current.clearUnsaved('/vault/note/draft.md') })

      expect(result.current.getNoteStatus('/vault/note/draft.md')).toBe('new')
    })

    it('keeps unsaved state stable when repeated edits do not change tracked paths', async () => {
      const { result } = await renderVaultLoader()
      const path = '/vault/note/draft.md'

      act(() => { result.current.trackUnsaved(path) })
      const trackedPaths = result.current.unsavedPaths

      act(() => { result.current.trackUnsaved(path) })

      expect(result.current.unsavedPaths).toBe(trackedPaths)

      act(() => { result.current.clearUnsaved(path) })
      const clearedPaths = result.current.unsavedPaths

      act(() => { result.current.clearUnsaved(path) })

      expect(result.current.unsavedPaths).toBe(clearedPaths)
    })

    it('tracks and clears pendingSave states separately from unsaved/new markers', async () => {
      const { result } = await renderVaultLoader()

      act(() => {
        result.current.addPendingSave('/vault/note/hello.md')
      })
      expect(result.current.getNoteStatus('/vault/note/hello.md')).toBe('pendingSave')

      act(() => {
        result.current.removePendingSave('/vault/note/hello.md')
      })
      expect(result.current.getNoteStatus('/vault/note/hello.md')).toBe('modified')
    })
  })
})

interface TransientPaths {
  pendingSavePaths?: Set<string>
  unsavedPaths?: Set<string>
}

describe('resolveNoteStatus', () => {
  const mf = (path: string, status: string): ModifiedFile => ({ path, relativePath: path.replace('/vault/', ''), status })
  const status = (
    path: string,
    newPaths: Set<string>,
    modifiedFiles: ModifiedFile[],
    transient: TransientPaths = {},
  ) => resolveNoteStatus({ path, newPaths, modifiedFiles, ...transient })

  it('returns new when path is in newPaths (not yet on disk)', () => {
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [])).toBe('new')
  })

  it('returns new for untracked files in git', () => {
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'untracked')])).toBe('new')
  })

  it('returns new for added files in git', () => {
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'added')])).toBe('new')
  })

  it('returns modified for git-modified files', () => {
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')])).toBe('modified')
  })

  it('returns clean for files not in git status', () => {
    expect(status('/vault/x.md', new Set(), [])).toBe('clean')
  })

  it('returns modified for deleted files so deleted previews keep diff affordances', () => {
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'deleted')])).toBe('modified')
  })

  it('returns clean for unsupported git statuses', () => {
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'renamed')])).toBe('clean')
  })

  it('newPaths takes priority over git modified', () => {
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [mf('/vault/x.md', 'modified')])).toBe('new')
  })

  it('pendingSave takes priority over new status', () => {
    const pendingSave = new Set(['/vault/x.md'])
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [], { pendingSavePaths: pendingSave })).toBe('pendingSave')
  })

  it('pendingSave takes priority over modified status', () => {
    const pendingSave = new Set(['/vault/x.md'])
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')], { pendingSavePaths: pendingSave })).toBe('pendingSave')
  })

  it('pendingSave takes priority over clean status', () => {
    const pendingSave = new Set(['/vault/x.md'])
    expect(status('/vault/x.md', new Set(), [], { pendingSavePaths: pendingSave })).toBe('pendingSave')
  })

  it('without pendingSavePaths parameter, behavior is unchanged', () => {
    // Omitting the optional parameter should produce the same results as before
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [])).toBe('new')
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')])).toBe('modified')
    expect(status('/vault/x.md', new Set(), [])).toBe('clean')
  })

  it('empty pendingSavePaths set does not affect other statuses', () => {
    const emptyPending = new Set<string>()
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [], { pendingSavePaths: emptyPending })).toBe('new')
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')], { pendingSavePaths: emptyPending })).toBe('modified')
    expect(status('/vault/x.md', new Set(), [], { pendingSavePaths: emptyPending })).toBe('clean')
  })

  it('unsaved takes priority over all other statuses', () => {
    const unsaved = new Set(['/vault/x.md'])
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [], { unsavedPaths: unsaved })).toBe('unsaved')
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')], { unsavedPaths: unsaved })).toBe('unsaved')
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [], { pendingSavePaths: new Set(['/vault/x.md']), unsavedPaths: unsaved })).toBe('unsaved')
  })

  it('without unsavedPaths parameter, behavior is unchanged', () => {
    expect(status('/vault/x.md', new Set(['/vault/x.md']), [])).toBe('new')
    expect(status('/vault/x.md', new Set(), [mf('/vault/x.md', 'modified')])).toBe('modified')
  })
})
