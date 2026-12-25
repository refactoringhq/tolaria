import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { VaultEntry } from '../types'
import { useVaultLoader } from './useVaultLoader'
import {
  backendInvokeFn,
  commandMock,
  createDeferred,
  defaultCommandFallback,
  mockEntries,
  mockModifiedFiles,
  rejected,
  renderVaultLoader,
  resetVaultLoaderBackend,
  resolved,
  tauriMockState,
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

  describe('reloadFolders', () => {
    it('refreshes folder tree from backend', async () => {
      const folders = [{ name: 'projects', path: 'projects', children: [] }]
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', resolved(mockEntries)],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved(folders)],
      ]))

      const { result } = await renderVaultLoader()

      expect(result.current.folders).toEqual(folders)

      const updatedFolders = [...folders, { name: 'journal', path: 'journal', children: [] }]
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault_folders', resolved(updatedFolders)],
      ], defaultCommandFallback))

      await act(async () => { await result.current.reloadFolders() })

      expect(result.current.folders).toEqual(updatedFolders)
    })

    it('returns an empty folder list when the refresh fails', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', resolved(mockEntries)],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', rejected(new Error('no folders'))],
        ['list_views', resolved([])],
      ]))

      const { result } = renderHook(() => useVaultLoader('/vault'))

      let folders: Array<{ name: string; path: string; children: [] }> = []
      await act(async () => {
        folders = await result.current.reloadFolders()
      })

      expect(folders).toEqual([])
      warnSpy.mockRestore()
    })
  })

  describe('reloadVault', () => {
    it('reports reload progress while reload_vault is pending', async () => {
      const reload = createDeferred<VaultEntry[]>()
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', () => reload.promise],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved([])],
        ['list_views', resolved([])],
      ]))

      const { result } = await renderVaultLoader()

      let pendingReload: Promise<VaultEntry[]> | null = null
      act(() => {
        pendingReload = result.current.reloadVault()
      })

      expect(result.current.isReloading).toBe(true)

      await act(async () => {
        reload.resolve(mockEntries)
        await pendingReload
      })

      expect(result.current.isReloading).toBe(false)
    })

    it('serializes overlapping vault reloads and runs one trailing reload', async () => {
      const firstReload = createDeferred<VaultEntry[]>()
      const secondReload = createDeferred<VaultEntry[]>()
      let reloadCalls = 0
      const nextReload = () => {
        reloadCalls += 1
        return reloadCalls === 1 ? firstReload.promise : secondReload.promise
      }
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', nextReload],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved([])],
        ['list_views', resolved([])],
      ]))

      const { result } = await renderVaultLoader()

      let firstReloadPromise: Promise<VaultEntry[]> | undefined
      await act(async () => {
        firstReloadPromise = result.current.reloadVault()
        void result.current.reloadVault()
        await Promise.resolve()
      })

      expect(reloadCalls).toBe(1)

      await act(async () => {
        firstReload.resolve([mockEntries[0]])
        await firstReloadPromise
      })

      await waitFor(() => {
        expect(reloadCalls).toBe(2)
      })

      await act(async () => {
        secondReload.resolve([
          { ...mockEntries[0], path: '/vault/note/trailing.md', filename: 'trailing.md', title: 'Trailing' },
        ])
        await Promise.resolve()
      })

      await waitFor(() => {
        expect(result.current.entries[0]?.title).toBe('Trailing')
      })
    })

    it('refreshes entries from reload_vault and reloads modified files', async () => {
      const reloadedEntry = {
        ...mockEntries[0],
        path: '/vault/note/reloaded.md',
        filename: 'reloaded.md',
        title: 'Reloaded',
      }

      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', resolved([reloadedEntry])],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved([])],
        ['list_views', resolved([])],
      ]))

      const { result } = await renderVaultLoader()

      let entries: VaultEntry[] = []
      await act(async () => {
        entries = await result.current.reloadVault()
      })

      expect(entries.map((entry) => entry.title)).toEqual(['Reloaded'])
      expect(result.current.entries.map((entry) => entry.title)).toEqual(['Reloaded'])
      expect(result.current.modifiedFiles).toEqual([])
    })

    it('returns an empty list when reloading the vault fails', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      backendInvokeFn.mockImplementation(commandMock([
        ['reload_vault', rejected(new Error('reload failed'))],
        ['list_vault', resolved(mockEntries)],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved([])],
        ['list_views', resolved([])],
      ]))

      const { result } = await renderVaultLoader()

      let entries: VaultEntry[] = []
      await act(async () => {
        entries = await result.current.reloadVault()
      })

      expect(entries).toEqual([])
      expect(result.current.entries).toEqual(mockEntries)
      warnSpy.mockRestore()
    })

    it('clears stale entries and marks the vault unavailable when the active vault disappears', async () => {
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const initialViews = [{
        filename: 'work.yml',
        definition: {
          name: 'Work',
          icon: null,
          color: null,
          order: null,
          sort: null,
          filters: { all: [] },
        },
      }]
      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', rejected(new Error('No such file or directory'))],
        ['check_vault_exists', resolved(false)],
        ['get_modified_files', resolved(mockModifiedFiles)],
        ['list_vault_folders', resolved([{ name: 'note', path: '/vault/note', children: [] }])],
        ['list_views', resolved(initialViews)],
      ]))

      const { result } = await renderVaultLoader()
      await waitFor(() => expect(result.current.views).toHaveLength(1))

      let entries: VaultEntry[] = []
      await act(async () => {
        entries = await result.current.reloadVault()
      })

      expect(entries).toEqual([])
      expect(result.current.entries).toEqual([])
      expect(result.current.folders).toEqual([])
      expect(result.current.views).toEqual([])
      expect(result.current.modifiedFiles).toEqual([])
      expect(result.current.unavailableVaultPath).toBe('/vault')
      warnSpy.mockRestore()
    })
  })

  describe('reloadViews', () => {
    it('refreshes views and falls back to an empty array when they are unavailable', async () => {
      const initialViews = [{
        filename: 'work.view',
        definition: {
          name: 'Work',
          icon: null,
          color: null,
          sort: null,
          filters: { all: [] },
        },
      }]
      const updatedViews = [{
        filename: 'projects.view',
        definition: {
          name: 'Projects',
          icon: null,
          color: null,
          sort: null,
          filters: { all: [] },
        },
      }]

      backendInvokeFn.mockImplementation(commandMock([
        ['list_vault', resolved(mockEntries)],
        ['reload_vault', resolved(mockEntries)],
        ['get_modified_files', resolved([])],
        ['list_vault_folders', resolved([])],
        ['list_views', resolved(initialViews)],
      ]))

      const { result } = await renderVaultLoader()
      expect(result.current.views).toEqual(initialViews)

      backendInvokeFn.mockImplementation(commandMock([
        ['list_views', resolved(updatedViews)],
      ], defaultCommandFallback))

      await act(async () => {
        const views = await result.current.reloadViews()
        expect(views).toEqual(updatedViews)
      })
      expect(result.current.views).toEqual(updatedViews)

      backendInvokeFn.mockImplementation(commandMock([
        ['list_views', rejected(new Error('views unavailable'))],
      ], defaultCommandFallback))

      await act(async () => {
        const views = await result.current.reloadViews()
        expect(views).toEqual([])
      })
    })
  })
})
