import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import type { VaultEntry } from '../types'
import { useVaultLoader } from './useVaultLoader'
import { workspaceIdentityFromVault } from '../utils/workspaces'
import {
  backendInvokeFn,
  commandMock,
  createDeferred,
  enableTauriMode,
  isVaultLoadCommand,
  mockEntries,
  resetVaultLoaderBackend,
  resolved,
  tauriMockState,
  waitForEntries,
} from './useVaultLoader.testFixtures'

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => tauriMockState.isTauri,
  mockInvoke: (cmd: string, args?: Record<string, unknown>) => backendInvokeFn(cmd, args),
}))

const workspaceDefaultInvoke = commandMock([
  ['list_vault', resolved(mockEntries)],
  ['reload_vault', resolved(mockEntries)],
  ['get_modified_files', resolved([])],
  ['list_vault_folders', resolved([])],
  ['list_views', resolved([])],
])

type EntryLoad = VaultEntry[] | Promise<VaultEntry[]>
type BackendFolder = ReturnType<typeof backendFolder>
type ViewFileFixture = ReturnType<typeof viewFile>

interface MountedFolderRootFixture {
  childName: string
  label: string
  rootPath: string
}

interface ViewFileOptions {
  filename: string
  name: string
}

interface WorkspaceBackendOptions {
  entriesByPath?: Record<string, EntryLoad>
  foldersByPath?: Record<string, BackendFolder[]>
  viewsByVaultPath?: Record<string, ViewFileFixture[]>
}

function entryForPath(path: string): VaultEntry {
  return {
    ...mockEntries[0],
    path: `${path}/note/hello.md`,
    title: path === '/team' ? 'Team Hello' : 'Personal Hello',
  }
}

function backendFolder(name: string) {
  return { name, path: 'projects', children: [] }
}

function mountedFolderRoot({ label, rootPath, childName }: MountedFolderRootFixture) {
  return {
    name: label,
    path: '',
    rootPath,
    children: [{ name: childName, path: 'projects', rootPath, children: [] }],
  }
}

function viewFile({ filename, name }: ViewFileOptions) {
  return {
    filename,
    definition: { name, icon: null, color: null, sort: null, filters: { all: [] } },
  }
}

function lookup<T>(record: Record<string, T> | undefined, key: string): T | undefined {
  return new Map(Object.entries(record ?? {})).get(key)
}

function stringArg(args: Record<string, unknown> | undefined, key: 'path' | 'vaultPath'): string {
  const value: unknown = args ? Reflect.get(args, key) : undefined
  return typeof value === 'string' ? value : ''
}

function workspaceResponses(options: WorkspaceBackendOptions, args?: Record<string, unknown>) {
  const path = stringArg(args, 'path')
  const loadEntries = () => Promise.resolve(lookup(options.entriesByPath, path) ?? [entryForPath(path)])
  return new Map<string, () => Promise<unknown>>([
    ['list_vault', loadEntries],
    ['reload_vault', loadEntries],
    ['list_vault_folders', () => Promise.resolve(lookup(options.foldersByPath, path) ?? [])],
    ['list_views', () => Promise.resolve(lookup(options.viewsByVaultPath, stringArg(args, 'vaultPath')) ?? [])],
    ['get_modified_files', () => Promise.resolve([])],
  ])
}

function mockWorkspaceBackend(options: WorkspaceBackendOptions = {}) {
  backendInvokeFn.mockImplementation((cmd: string, args?: Record<string, unknown>) => {
    const response = workspaceResponses(options, args).get(cmd)
    return response ? response() : Promise.resolve(null)
  })
}

describe('useVaultLoader workspaces', () => {
  beforeEach(() => {
    resetVaultLoaderBackend(workspaceDefaultInvoke)
  })

  it('loads entries from every mounted workspace and annotates provenance', async () => {
    mockWorkspaceBackend()

    const vaults = [
      { label: 'Personal', path: '/personal', alias: 'personal', available: true, mounted: true },
      { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true },
    ]
    const { result } = renderHook(() => useVaultLoader('/personal', vaults, '/personal'))

    await waitForEntries(result, 2)

    expect(result.current.entries.map((entry) => entry.workspace?.alias).sort()).toEqual(['personal', 'team'])
    expect(result.current.entries.find((entry) => entry.workspace?.alias === 'team')?.workspace?.defaultForNewNotes).toBe(false)
  })

  it('loads one folder root per mounted workspace when folder vaults are provided', async () => {
    const vaults = [
      { label: 'Personal', path: '/personal', alias: 'personal', available: true, mounted: true },
      { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true },
    ]
    mockWorkspaceBackend({
      foldersByPath: {
        '/personal': [backendFolder('personal-projects')],
        '/team': [backendFolder('team-projects')],
      },
    })

    const { result } = renderHook(() => useVaultLoader('/personal', vaults, '/personal', vaults))

    await waitForEntries(result, 2)
    await waitFor(() => {
      expect(result.current.folders).toEqual([
        mountedFolderRoot({ label: 'Personal', rootPath: '/personal', childName: 'personal-projects' }),
        mountedFolderRoot({ label: 'Team', rootPath: '/team', childName: 'team-projects' }),
      ])
    })
  })

  it('keeps the active vault folder root visible when it is absent from mounted folder vaults', async () => {
    const entryVaults = [
      { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: false },
      { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true },
    ]
    const folderVaults = [entryVaults[1]]
    mockWorkspaceBackend({
      foldersByPath: {
        '/brian': [backendFolder('brian-projects')],
        '/laputa': [backendFolder('laputa-projects')],
      },
    })

    const { result } = renderHook(() => useVaultLoader('/brian', entryVaults, '/laputa', folderVaults))

    await waitForEntries(result, 2)
    await waitFor(() => {
      expect(result.current.folders).toEqual([
        mountedFolderRoot({ label: 'Laputa', rootPath: '/laputa', childName: 'laputa-projects' }),
        mountedFolderRoot({ label: 'brian', rootPath: '/brian', childName: 'brian-projects' }),
      ])
    })
  })

  it('updates workspace default metadata without reloading vault contents', async () => {
    mockWorkspaceBackend()
    const vaults = [
      { label: 'Personal', path: '/personal', alias: 'personal', available: true, mounted: true },
      { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true },
    ]
    const { result, rerender } = renderHook(
      ({ defaultPath }) => useVaultLoader('/personal', vaults, defaultPath, vaults),
      { initialProps: { defaultPath: '/personal' } },
    )

    await waitForEntries(result, 2)
    const vaultLoadCalls = backendInvokeFn.mock.calls.filter(([command]) => isVaultLoadCommand(command)).length
    const folderLoadCalls = backendInvokeFn.mock.calls.filter(([command]) => command === 'list_vault_folders').length

    rerender({ defaultPath: '/team' })

    await waitFor(() => {
      expect(result.current.entries.find((entry) => entry.workspace?.path === '/team')?.workspace?.defaultForNewNotes).toBe(true)
    })
    expect(backendInvokeFn.mock.calls.filter(([command]) => isVaultLoadCommand(command))).toHaveLength(vaultLoadCalls)
    expect(backendInvokeFn.mock.calls.filter(([command]) => command === 'list_vault_folders')).toHaveLength(folderLoadCalls)
  })

  it('loads a newly added workspace incrementally without clearing existing entries', async () => {
    mockWorkspaceBackend()
    const personal = { label: 'Personal', path: '/personal', alias: 'personal', available: true, mounted: true }
    const team = { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true }
    const { result, rerender } = renderHook(
      ({ vaults }) => useVaultLoader('/personal', vaults, '/personal', vaults),
      { initialProps: { vaults: [personal] } },
    )

    await waitForEntries(result, 1)
    expect(result.current.entries.map((entry) => entry.workspace?.path)).toEqual(['/personal'])

    rerender({ vaults: [personal, team] })

    expect(result.current.entries.map((entry) => entry.workspace?.path)).toContain('/personal')
    await waitForEntries(result, 2)
    expect(result.current.entries.map((entry) => entry.workspace?.path).sort()).toEqual(['/personal', '/team'])
  })

  it('keeps preloaded workspace entries mounted when switching the visible vault', async () => {
    mockWorkspaceBackend()
    const personal = { label: 'Personal', path: '/personal', alias: 'personal', available: true, mounted: true }
    const team = { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true }
    const vaults = [personal, team]
    const { result, rerender } = renderHook(
      ({ path }) => useVaultLoader(path, vaults, path),
      { initialProps: { path: '/personal' } },
    )

    await waitForEntries(result, 2)
    const vaultLoadCalls = backendInvokeFn.mock.calls.filter(([command]) => isVaultLoadCommand(command)).length

    rerender({ path: '/team' })

    expect(result.current.isLoading).toBe(false)
    expect(result.current.entries.map((entry) => entry.workspace?.path).sort()).toEqual(['/personal', '/team'])
    await waitFor(() => {
      expect(backendInvokeFn.mock.calls.filter(([command]) => isVaultLoadCommand(command))).toHaveLength(vaultLoadCalls)
    })
  })

  it('reloads scoped folder roots when another mounted workspace is added', async () => {
    const brian = { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: true }
    const laputa = { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true }
    const third = { label: 'Third', path: '/third', alias: 'third', available: true, mounted: true }
    mockWorkspaceBackend({
      foldersByPath: {
        '/brian': [backendFolder('brian-root')],
        '/laputa': [backendFolder('laputa-root')],
        '/third': [backendFolder('third-root')],
      },
    })
    const { result, rerender } = renderHook(
      ({ folderVaults }) => useVaultLoader('/brian', [brian, laputa, third], '/brian', folderVaults),
      { initialProps: { folderVaults: [brian] } },
    )

    await waitForEntries(result, 3)
    await waitFor(() => {
      expect(result.current.folders.map((folder) => folder.name)).toEqual(['brian-root'])
    })

    rerender({ folderVaults: [brian, laputa] })

    await waitFor(() => {
      expect(result.current.folders.map((folder) => folder.rootPath)).toEqual(['/brian', '/laputa'])
    })

    rerender({ folderVaults: [brian, laputa, third] })

    await waitFor(() => {
      expect(result.current.folders.map((folder) => folder.rootPath)).toEqual(['/brian', '/laputa', '/third'])
    })
  })

  it('loads secondary workspaces progressively without an I/O stampede', async () => {
    const laputaLoad = createDeferred<VaultEntry[]>()
    const brian = { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: true }
    const laputa = { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true }
    const team = { label: 'Team', path: '/team', alias: 'team', available: true, mounted: true }
    const vaults = [brian, laputa, team]

    mockWorkspaceBackend({
      entriesByPath: { '/laputa': laputaLoad.promise },
    })

    const { result } = renderHook(() => useVaultLoader('/brian', vaults, '/brian', vaults))

    await waitFor(() => expect(result.current.entries.map((entry) => entry.workspace?.path)).toEqual(['/brian']))
    expect(backendInvokeFn.mock.calls.some(([command, args]) => (
      isVaultLoadCommand(command) && args?.path === '/team'
    ))).toBe(false)

    await act(async () => {
      laputaLoad.resolve([{ ...mockEntries[0], path: '/laputa/note/hello.md' }])
    })

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.workspace?.path).sort()).toEqual(['/brian', '/laputa', '/team'])
    })
  })

  it('derives a nested workspace from its loaded ancestor instead of scanning twice', async () => {
    const parent = { label: 'Parent', path: '/vault', alias: 'parent', available: true, mounted: true }
    const nested = { label: 'Nested', path: '/vault/nested', alias: 'nested', available: true, mounted: true }
    mockWorkspaceBackend({
      entriesByPath: {
        '/vault': [
          { ...entryForPath('/vault'), path: '/vault/root.md' },
          { ...entryForPath('/vault'), path: '/vault/nested/inside.md' },
        ],
      },
    })

    const { result } = renderHook(() => useVaultLoader('/vault', [parent, nested], '/vault'))

    await waitForEntries(result, 2)
    await waitFor(() => {
      expect(result.current.entries.find((entry) => entry.path.endsWith('inside.md'))?.workspace?.path)
        .toBe('/vault/nested')
    })
    expect(backendInvokeFn.mock.calls.filter(([command, args]) => (
      isVaultLoadCommand(command) && args?.path === '/vault/nested'
    ))).toHaveLength(0)
  })

  it('preserves mounted workspace entries that arrive while the active vault scan is pending', async () => {
    const field = { label: 'Field Notes', path: '/field', alias: 'field', available: true, mounted: true }
    const research = { label: 'Research Lab', path: '/research', alias: 'research', available: true, mounted: true }
    const vaults = [field, research]
    const fieldLoad = createDeferred<VaultEntry[]>()
    mockWorkspaceBackend({
      entriesByPath: { '/field': fieldLoad.promise },
    })

    const { result } = renderHook(() => useVaultLoader('/field', vaults, '/field', vaults))

    act(() => {
      result.current.addEntry({
        ...mockEntries[0],
        path: '/research/note/hello.md',
        title: 'Research Hello',
        workspace: workspaceIdentityFromVault(research, { defaultWorkspacePath: '/field' }),
      })
    })

    act(() => {
      fieldLoad.resolve([{ ...mockEntries[0], path: '/field/note/hello.md', title: 'Field Hello' }])
    })

    await waitFor(() => {
      expect(result.current.entries.map((entry) => entry.workspace?.path).sort()).toEqual(['/field', '/research'])
    })
  })

  it('uses cached vault listing for background workspace loads in Tauri mode', async () => {
    await enableTauriMode()
    const brian = { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: true }
    const laputa = { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true }
    const vaults = [brian, laputa]
    mockWorkspaceBackend()

    const { result } = renderHook(() => useVaultLoader('/brian', vaults, '/brian', vaults))

    await waitForEntries(result, 2)

    const laputaLoadCommands = backendInvokeFn.mock.calls
      .filter(([, args]) => args?.path === '/laputa')
      .map(([command]) => command)
    expect(laputaLoadCommands).toContain('list_vault')
    expect(laputaLoadCommands).not.toContain('reload_vault')
  })

  it('clears stale views immediately when switching to another preloaded workspace', async () => {
    mockWorkspaceBackend({
      viewsByVaultPath: {
        '/brian': [viewFile({ filename: 'brian.yml', name: 'Brian View' })],
      },
    })
    const brian = { label: 'Brian', path: '/brian', alias: 'brian', available: true, mounted: true }
    const laputa = { label: 'Laputa', path: '/laputa', alias: 'laputa', available: true, mounted: true }
    const vaults = [brian, laputa]
    const { result, rerender } = renderHook(
      ({ path }) => useVaultLoader(path, vaults, path),
      { initialProps: { path: '/brian' } },
    )

    await waitFor(() => {
      expect(result.current.views.map((view) => view.filename)).toEqual(['brian.yml'])
    })

    rerender({ path: '/laputa' })

    expect(result.current.views).toEqual([])
    await waitFor(() => {
      expect(result.current.views).toEqual([])
    })
  })
})
