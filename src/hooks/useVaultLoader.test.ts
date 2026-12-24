import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { VaultEntry, FolderNode } from '../types'
import { useVaultLoader } from './useVaultLoader'
import {
  backendInvokeFn,
  buildReloadVaultPathMock,
  createDeferred,
  type MockInvoke,
  EMPTY_ARRAY_COMMANDS,
  enableTauriMode,
  isVaultLoadCommand,
  mockCachedStartupEntries,
  mockEntries,
  mockModifiedFiles,
  renderVaultLoader,
  resetVaultLoaderBackend,
  tauriMockState,
  waitForEntries,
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

  it('loads entries on mount', async () => {
    const { result } = await renderVaultLoader()

    expect(result.current.entries[0].title).toBe('Hello')
  })

  it('normalizes missing entry and view string metadata from vault load', async () => {
    backendInvokeFn.mockImplementation(((cmd: string) => {
      if (isVaultLoadCommand(cmd)) {
        return Promise.resolve([
          {
            path: '/vault/note/missing-title.md',
            filename: undefined,
            title: undefined,
            aliases: undefined,
            outgoingLinks: undefined,
            relationships: undefined,
            properties: undefined,
          },
        ])
      }
      if (cmd === 'list_views') return Promise.resolve([{ filename: undefined, definition: {} }])
      if (cmd === 'get_modified_files') return Promise.resolve([])
      if (cmd === 'list_vault_folders') return Promise.resolve([])
      return Promise.resolve(null)
    }) as MockInvoke)

    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitForEntries(result)
    await waitFor(() => {
      expect(result.current.views).toHaveLength(1)
    })

    expect(result.current.entries[0]).toMatchObject({
      path: '/vault/note/missing-title.md',
      filename: 'missing-title.md',
      title: 'missing-title',
      aliases: [],
      outgoingLinks: [],
      relationships: {},
      properties: {},
    })
    expect(result.current.views[0]).toMatchObject({
      filename: 'view-1.yml',
      definition: {
        name: 'View 1',
        icon: null,
        color: null,
        sort: null,
        filters: { all: [] },
      },
    })
  })

  it('reports initial vault loading until the note scan resolves', async () => {
    const entriesLoad = createDeferred<VaultEntry[]>()
    backendInvokeFn.mockImplementation(((cmd: string) => {
      if (isVaultLoadCommand(cmd)) return entriesLoad.promise
      if (cmd === 'get_modified_files') return Promise.resolve([])
      if (cmd === 'list_vault_folders') return Promise.resolve([])
      if (cmd === 'list_views') return Promise.resolve([])
      return Promise.resolve(null)
    }) as MockInvoke)

    const { result } = renderHook(() => useVaultLoader('/vault'))

    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      entriesLoad.resolve(mockEntries)
      await entriesLoad.promise
    })

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false)
    })
  })

  it('loads folders while the initial note scan is still pending', async () => {
    const entriesLoad = createDeferred<VaultEntry[]>()
    const folders: FolderNode[] = [{ name: 'Projects', path: 'Projects', children: [] }]
    backendInvokeFn.mockImplementation(((cmd: string) => {
      if (isVaultLoadCommand(cmd)) return entriesLoad.promise
      if (cmd === 'get_modified_files') return Promise.resolve([])
      if (cmd === 'list_vault_folders') return Promise.resolve(folders)
      if (cmd === 'list_views') return Promise.resolve([])
      return Promise.resolve(null)
    }) as MockInvoke)

    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitFor(() => {
      expect(result.current.folders).toEqual(folders)
    })
    expect(result.current.isLoading).toBe(true)

    await act(async () => {
      entriesLoad.resolve(mockEntries)
      await entriesLoad.promise
    })

    await waitFor(() => {
      expect(result.current.entries).toEqual(mockEntries)
      expect(result.current.isLoading).toBe(false)
    })
  })

  it('loads modified files on mount', async () => {
    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitForModifiedFiles(result)

    expect(result.current.modifiedFiles[0].status).toBe('modified')
  })

  it('does nothing until a real vault path exists', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const { result } = renderHook(() => useVaultLoader(''))

    await waitFor(() => {
      expect(result.current.entries).toEqual([])
      expect(result.current.modifiedFiles).toEqual([])
      expect(result.current.modifiedFilesError).toBeNull()
    })

    expect(backendInvokeFn).not.toHaveBeenCalled()
    expect(warnSpy).not.toHaveBeenCalled()

    warnSpy.mockRestore()
  })

  it('loads initial main-window vault entries from the cached listing in Tauri mode', async () => {
    await enableTauriMode()
    mockCachedStartupEntries({ cachedPath: '/vault/cached.md', freshPath: '/vault/fresh.md', metadata: { isA: 'Type' } })

    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.title)).toEqual(['Cached'])
    })
    const issuedCommands = backendInvokeFn.mock.calls.map(([command]) => command)
    expect(issuedCommands).toContain('list_vault')
    expect(issuedCommands).not.toContain('reload_vault')
  })

  it('uses cached initial vault entries in Tauri note-window mode', async () => {
    await enableTauriMode()
    window.history.replaceState(
      {},
      '',
      '/?window=note&path=%2Fvault%2Fnote%2Fhello.md&vault=%2Fvault&title=Hello',
    )
    mockCachedStartupEntries({ cachedPath: '/vault/note/cached.md', freshPath: '/vault/note/fresh.md' })

    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.title)).toEqual(['Cached'])
    })
    const issuedCommands = backendInvokeFn.mock.calls.map(([command]) => command)
    expect(issuedCommands).toContain('list_vault')
    expect(issuedCommands).not.toContain('reload_vault')
  })

  it('uses cached active mounted workspace entries on startup in Tauri mode', async () => {
    await enableTauriMode()
    const brian = { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: true }
    const laputa = { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true }
    const vaults = [laputa, brian]
    const laputaStartupResponses: Partial<Record<string, VaultEntry[]>> = {
      reload_vault: [
        { ...mockEntries[0], path: '/laputa/note/fresh.md', filename: 'fresh.md', title: 'Fresh' },
      ],
      list_vault: [
        { ...mockEntries[0], path: '/laputa/note/cached.md', filename: 'cached.md', title: 'Cached' },
      ],
    }

    backendInvokeFn.mockImplementation(((cmd: string, args?: Record<string, unknown>) => {
      const response = args?.path === '/laputa' ? laputaStartupResponses[cmd] : undefined
      if (response) return Promise.resolve(response)
      if (EMPTY_ARRAY_COMMANDS.has(cmd)) return Promise.resolve([])
      return Promise.resolve(null)
    }) as MockInvoke)

    const { result } = renderHook(() => useVaultLoader('/laputa', vaults, '/laputa', vaults))

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.title)).toEqual(['Cached'])
    })

    const laputaLoadCommands = backendInvokeFn.mock.calls
      .filter(([, args]) => args?.path === '/laputa')
      .map(([command]) => command)
    expect(laputaLoadCommands).toContain('list_vault')
    expect(laputaLoadCommands).not.toContain('reload_vault')
  })

  it('marks the vault unavailable when the initial load finds a missing active vault', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    backendInvokeFn.mockImplementation(((cmd: string) => {
      if (isVaultLoadCommand(cmd)) return Promise.reject(new Error('No such file or directory'))
      if (cmd === 'check_vault_exists') return Promise.resolve(false)
      if (cmd === 'get_modified_files') return Promise.resolve(mockModifiedFiles)
      if (cmd === 'list_vault_folders') return Promise.reject(new Error('Active vault is not available'))
      if (cmd === 'list_views') return Promise.reject(new Error('Active vault is not available'))
      return Promise.resolve(null)
    }) as MockInvoke)

    const { result } = renderHook(() => useVaultLoader('/vault'))

    await waitFor(() => {
      expect(result.current.unavailableVaultPath).toBe('/vault')
    })
    expect(result.current.entries).toEqual([])
    expect(result.current.folders).toEqual([])
    expect(result.current.views).toEqual([])
    expect(result.current.modifiedFiles).toEqual([])

    warnSpy.mockRestore()
  })

  it('ignores stale reload_vault results after the vault path changes', async () => {
    await enableTauriMode()
    const firstLoad = createDeferred<VaultEntry[]>()
    const secondLoad = createDeferred<VaultEntry[]>()

    backendInvokeFn.mockImplementation(buildReloadVaultPathMock(new Map([
      ['/vault-a', firstLoad.promise],
      ['/vault-b', secondLoad.promise],
    ])))

    const { result, rerender } = renderHook(
      ({ path }) => useVaultLoader(path),
      { initialProps: { path: '/vault-a' } },
    )

    rerender({ path: '/vault-b' })

    await act(async () => {
      firstLoad.resolve([
        { ...mockEntries[0], path: '/vault-a/stale.md', filename: 'stale.md', title: 'Stale', isA: 'Type' },
      ])
      await firstLoad.promise
    })

    expect(result.current.entries).toEqual([])

    await act(async () => {
      secondLoad.resolve([
        { ...mockEntries[0], path: '/vault-b/journal.md', filename: 'journal.md', title: 'Journal', isA: 'Type' },
        { ...mockEntries[0], path: '/vault-b/2026-03-11.md', filename: '2026-03-11.md', title: 'March 11', isA: 'Journal' },
      ])
      await secondLoad.promise
    })

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.title)).toEqual(['Journal', 'March 11'])
    })
  })
})
