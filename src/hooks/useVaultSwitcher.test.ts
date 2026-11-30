import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act, waitFor } from '@testing-library/react'
import { useVaultSwitcher, DEFAULT_VAULTS } from './useVaultSwitcher'
import type { PersistedVaultList } from './useVaultSwitcher'

const mockDefaultVaultPath = '/mock/Documents/Getting Started'
const expectedDefaultVaultPath = DEFAULT_VAULTS[0].path || mockDefaultVaultPath

let mockVaultListStore: PersistedVaultList = { vaults: [], active_vault: null, hidden_defaults: [] }

const mockInvokeFn = vi.fn((cmd: string, args?: Record<string, unknown>): Promise<unknown> => {
  if (cmd === 'load_vault_list') return Promise.resolve({ ...mockVaultListStore })
  if (cmd === 'save_vault_list') {
    mockVaultListStore = { ...(args as { list: PersistedVaultList }).list }
    return Promise.resolve(null)
  }
  if (cmd === 'get_default_vault_path') return Promise.resolve(mockDefaultVaultPath)
  if (cmd === 'sync_mcp_bridge_vault') return Promise.resolve(args?.vaultPath ? 'started' : 'stopped')
  if (cmd === 'check_vault_exists') return Promise.resolve(true)
  return Promise.resolve(null)
})

vi.mock('@tauri-apps/api/core', () => ({
  invoke: vi.fn(),
}))

vi.mock('../mock-tauri', () => ({
  isTauri: () => false,
  mockInvoke: (cmd: string, args?: Record<string, unknown>) => mockInvokeFn(cmd, args),
}))

vi.mock('../utils/vault-dialog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../utils/vault-dialog')>()
  return {
    ...actual,
    pickFolder: vi.fn(),
  }
})

import { NativeFolderPickerBlockedError, pickFolder } from '../utils/vault-dialog'

type MockInvokeOverrides = {
  checkVaultExists?: boolean | ((args: { path?: string }) => boolean)
  createEmptyVault?: (args: { targetPath: string }) => Promise<unknown> | unknown
  createGettingStartedVault?: (args: { targetPath: string }) => Promise<unknown> | unknown
}

function handleVaultListCommand(cmd: string, args?: Record<string, unknown>): Promise<unknown> | undefined {
  if (cmd === 'load_vault_list') return Promise.resolve({ ...mockVaultListStore })
  if (cmd !== 'save_vault_list') return undefined
  mockVaultListStore = { ...(args as { list: PersistedVaultList }).list }
  return Promise.resolve(null)
}

function handleVaultStateCommand(
  cmd: string,
  args: Record<string, unknown> | undefined,
  overrides: MockInvokeOverrides,
): Promise<unknown> | undefined {
  if (cmd === 'get_default_vault_path') return Promise.resolve(mockDefaultVaultPath)
  if (cmd === 'sync_mcp_bridge_vault') return Promise.resolve(args?.vaultPath ? 'started' : 'stopped')
  if (cmd === 'check_vault_exists') {
    const checkVaultExists = overrides.checkVaultExists
    return Promise.resolve(typeof checkVaultExists === 'function'
      ? checkVaultExists(args as { path?: string })
      : checkVaultExists ?? true)
  }
  return undefined
}

function handleVaultCreationCommand(
  cmd: string,
  args: Record<string, unknown> | undefined,
  overrides: MockInvokeOverrides,
): Promise<unknown> | undefined {
  if (cmd === 'create_empty_vault' && overrides.createEmptyVault) return Promise.resolve().then(() => overrides.createEmptyVault?.(args as { targetPath: string }))
  if (cmd === 'create_getting_started_vault' && overrides.createGettingStartedVault) return Promise.resolve().then(() => overrides.createGettingStartedVault?.(args as { targetPath: string }))
  return undefined
}

describe('useVaultSwitcher', () => {
  const onSwitch = vi.fn()
  const onToast = vi.fn()

  const setMockInvokeBehavior = (overrides: MockInvokeOverrides = {}) => {
    mockInvokeFn.mockImplementation((cmd, args) =>
      handleVaultListCommand(cmd, args)
      ?? handleVaultStateCommand(cmd, args, overrides)
      ?? handleVaultCreationCommand(cmd, args, overrides)
      ?? Promise.resolve(null))
  }

  const renderLoadedVaultSwitcher = async () => {
    const hook = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
    await waitFor(() => {
      expect(hook.result.current.loaded).toBe(true)
    })
    return hook
  }

  const setWorkVaultWithHiddenGettingStarted = () => {
    mockVaultListStore = {
      vaults: [{ label: 'Work', path: '/work/vault' }],
      active_vault: '/work/vault',
      hidden_defaults: [expectedDefaultVaultPath],
    }
  }

  beforeEach(() => {
    vi.resetAllMocks()
    mockVaultListStore = { vaults: [], active_vault: null, hidden_defaults: [] }
    setMockInvokeBehavior()
  })

  it('loads the default vault when the resolved path exists', async () => {
    const { result } = await renderLoadedVaultSwitcher()

    expect(result.current.allVaults).toEqual([{ label: 'Getting Started', path: expectedDefaultVaultPath, managedDefault: true }])
    expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
  })

  it('persists workspace identity changes for the implicit default vault', async () => {
    const { result } = await renderLoadedVaultSwitcher()

    act(() => {
      result.current.updateWorkspaceIdentity(expectedDefaultVaultPath, { mounted: false, shortLabel: 'GS' })
    })

    await waitFor(() => {
      expect(result.current.allVaults).toEqual([
        expect.objectContaining({
          path: expectedDefaultVaultPath,
          managedDefault: true,
          mounted: false,
          shortLabel: 'GS',
        }),
      ])
    })
    await waitFor(() => {
      expect(mockVaultListStore.vaults).toEqual([
        expect.objectContaining({
          path: expectedDefaultVaultPath,
          mounted: false,
          shortLabel: 'GS',
        }),
      ])
    })
  })

  it('loads persisted vaults on mount', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'My Vault', path: '/Users/luca/Laputa' }],
      active_vault: '/Users/luca/Laputa',
    }

    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))

    await waitFor(() => {
      expect(result.current.loaded).toBe(true)
    })

    expect(result.current.allVaults).toHaveLength(2) // default + persisted
    expect(result.current.allVaults[1].label).toBe('My Vault')
    expect(result.current.allVaults[1].path).toBe('/Users/luca/Laputa')
    expect(result.current.allVaults[1].available).toBe(true)
    expect(result.current.vaultPath).toBe('/Users/luca/Laputa')
    expect(mockInvokeFn).toHaveBeenCalledWith('load_vault_list', {})
  })

  it('marks unavailable vaults when check_vault_exists returns false', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'External', path: '/Volumes/USB/vault' }],
      active_vault: null,
    }
    setMockInvokeBehavior({
      checkVaultExists: ({ path }) => path === expectedDefaultVaultPath,
    })

    const { result } = await renderLoadedVaultSwitcher()
    const externalVault = result.current.allVaults.find(vault => vault.label === 'External')

    expect(externalVault?.available).toBe(false)
    expect(externalVault?.label).toBe('External')
  })

  it('persists vault list when adding a vault via handleVaultCloned', async () => {
    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))

    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    act(() => {
      result.current.handleVaultCloned('/cloned/vault', 'Cloned')
    })

    await waitFor(() => {
      expect(mockInvokeFn).toHaveBeenCalledWith('save_vault_list', expect.objectContaining({
        list: expect.objectContaining({
          vaults: expect.arrayContaining([
            expect.objectContaining({ label: 'Cloned', path: '/cloned/vault' }),
          ]),
        }),
      }))
    })
  })

  it.each([
    ['Windows', 'C:\\Users\\me\\Documents\\My Vault', 'My Vault'],
    ['POSIX', '/Users/me/Documents/My Vault', 'My Vault'],
  ])('saves the folder name for a new %s vault', async (_platform, path, label) => {
    vi.mocked(pickFolder).mockResolvedValueOnce(path)
    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.handleOpenLocalFolder()
    })

    await waitFor(() => {
      expect(mockVaultListStore.vaults).toEqual(expect.arrayContaining([
        expect.objectContaining({ path, label }),
      ]))
    })
  })

  it('registers an onboarding vault selection before switching to it', async () => {
    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.registerVaultSelection('/selected/vault', 'Selected Vault')
    })

    expect(result.current.vaultPath).toBe('/selected/vault')
    expect(result.current.selectedVaultPath).toBe('/selected/vault')
    expect(mockVaultListStore).toEqual({
      vaults: [{
        label: 'Selected Vault',
        path: '/selected/vault',
        alias: null,
        color: null,
        icon: null,
        mounted: true,
      }],
      active_vault: '/selected/vault',
      default_workspace_path: '/selected/vault',
      hidden_defaults: [],
    })
  })

  it('registers the canonical Getting Started vault without persisting a duplicate entry', async () => {
    setMockInvokeBehavior({
      checkVaultExists: ({ path }) => path === expectedDefaultVaultPath,
    })

    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.registerVaultSelection(expectedDefaultVaultPath, 'Getting Started')
    })

    expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
    expect(result.current.selectedVaultPath).toBe(expectedDefaultVaultPath)
    expect(result.current.allVaults).toEqual([{ label: 'Getting Started', path: expectedDefaultVaultPath, managedDefault: true }])
    expect(mockVaultListStore).toEqual({
      vaults: [],
      active_vault: expectedDefaultVaultPath,
      default_workspace_path: expectedDefaultVaultPath,
      hidden_defaults: [],
    })
  })

  it('persists active vault when switching', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'Work', path: '/work/vault' }],
      active_vault: null,
    }

    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))

    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    act(() => {
      result.current.switchVault('/work/vault')
    })

    await waitFor(() => {
      expect(mockInvokeFn).toHaveBeenCalledWith('save_vault_list', expect.objectContaining({
        list: expect.objectContaining({
          active_vault: '/work/vault',
        }),
      }))
    })
    expect(onSwitch).toHaveBeenCalled()
  })

  it('does not persist the implicit default vault as an active selection', async () => {
    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))

    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
    expect(result.current.selectedVaultPath).toBeNull()
    expect(mockVaultListStore.active_vault).toBeNull()
  })

  it('stops the MCP bridge when there is no selected active vault', async () => {
    await renderLoadedVaultSwitcher()

    await waitFor(() => {
      expect(mockInvokeFn).toHaveBeenCalledWith('sync_mcp_bridge_vault', { vaultPath: null })
    })
  })

  it('syncs the MCP bridge to a persisted active vault', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'Work', path: '/work/vault' }],
      active_vault: '/work/vault',
      hidden_defaults: [],
    }

    await renderLoadedVaultSwitcher()

    await waitFor(() => {
      expect(mockInvokeFn).toHaveBeenCalledWith('sync_mcp_bridge_vault', { vaultPath: '/work/vault' })
    })
  })

  it('syncs the MCP bridge after switching vaults', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'Work', path: '/work/vault' }],
      active_vault: null,
      hidden_defaults: [],
    }

    const { result } = await renderLoadedVaultSwitcher()

    act(() => {
      result.current.switchVault('/work/vault')
    })

    await waitFor(() => {
      expect(mockInvokeFn).toHaveBeenCalledWith('sync_mcp_bridge_vault', { vaultPath: '/work/vault' })
    })
  })

  it('keeps the implicit default vault out of the list when its path is missing', async () => {
    setMockInvokeBehavior({ checkVaultExists: false })

    const { result } = await renderLoadedVaultSwitcher()

    expect(result.current.allVaults).toEqual([])
    expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
    expect(result.current.isGettingStartedHidden).toBe(false)
  })

  it('drops stale canonical Getting Started entries when the starter path is missing', async () => {
    mockVaultListStore = {
      vaults: [
        { label: 'Getting Started', path: expectedDefaultVaultPath },
        { label: 'Work', path: '/work/vault' },
      ],
      active_vault: '/work/vault',
      hidden_defaults: [],
    }
    setMockInvokeBehavior({
      checkVaultExists: ({ path }) => path === '/work/vault',
    })

    const { result } = await renderLoadedVaultSwitcher()

    expect(result.current.allVaults).toEqual([{
      label: 'Work',
      path: '/work/vault',
      alias: undefined,
      color: null,
      icon: null,
      mounted: true,
      available: true,
    }])
    expect(result.current.vaultPath).toBe('/work/vault')

    await waitFor(() => {
      expect(mockVaultListStore).toEqual({
        vaults: [{
          label: 'Work',
          path: '/work/vault',
          alias: null,
          color: null,
          icon: null,
          mounted: true,
        }],
        active_vault: '/work/vault',
        default_workspace_path: '/work/vault',
        hidden_defaults: [],
      })
    })
  })

  it('clears a stale canonical Getting Started selection when the starter path is missing', async () => {
    mockVaultListStore = {
      vaults: [{ label: 'Getting Started', path: expectedDefaultVaultPath }],
      active_vault: expectedDefaultVaultPath,
      hidden_defaults: [],
    }
    setMockInvokeBehavior({ checkVaultExists: false })

    const { result } = await renderLoadedVaultSwitcher()

    expect(result.current.allVaults).toEqual([])
    expect(result.current.selectedVaultPath).toBeNull()

    await waitFor(() => {
      expect(mockVaultListStore).toEqual({
        vaults: [],
        active_vault: null,
        default_workspace_path: null,
        hidden_defaults: [],
      })
    })
  })

  it('handles load error gracefully', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockInvokeFn.mockImplementation((cmd: string) => {
      if (cmd === 'load_vault_list') return Promise.reject(new Error('disk error'))
      if (cmd === 'get_default_vault_path') return Promise.resolve(mockDefaultVaultPath)
      if (cmd === 'check_vault_exists') return Promise.resolve(true)
      return Promise.resolve(null)
    })

    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))

    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    // Should fall back to defaults
    expect(result.current.allVaults).toHaveLength(1)
    expect(result.current.allVaults[0].label).toBe('Getting Started')
    expect(result.current.allVaults[0].path).toBe(expectedDefaultVaultPath)
    warnSpy.mockRestore()
  })

  it('does not duplicate vaults with same path', async () => {
    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    act(() => {
      result.current.handleVaultCloned('/some/vault', 'First')
    })
    act(() => {
      result.current.handleVaultCloned('/some/vault', 'Duplicate')
    })

    const extras = result.current.allVaults.filter(v => v.path === '/some/vault')
    expect(extras).toHaveLength(1)
  })

  it('opens local folder and persists', async () => {
    const { pickFolder } = await import('../utils/vault-dialog')
    vi.mocked(pickFolder).mockResolvedValue('/Users/luca/MyVault')

    const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
    await waitFor(() => { expect(result.current.loaded).toBe(true) })

    await act(async () => {
      await result.current.handleOpenLocalFolder()
    })

    expect(result.current.allVaults.some(v => v.path === '/Users/luca/MyVault')).toBe(true)
    expect(onToast).toHaveBeenCalledWith('Vault "MyVault" opened')
  })

  it('shows a clear toast when folder picking is blocked until restart', async () => {
    const { pickFolder } = await import('../utils/vault-dialog')
    vi.mocked(pickFolder).mockRejectedValue(new NativeFolderPickerBlockedError())

    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.handleOpenLocalFolder()
    })

    expect(onToast).toHaveBeenCalledWith(
      'Tolaria needs a restart before macOS can open another folder picker. Restart to apply the downloaded update and try again.',
    )
  })

  it('creates an empty vault and switches to it', async () => {
    const { pickFolder } = await import('../utils/vault-dialog')
    vi.mocked(pickFolder).mockResolvedValue('/Users/luca/New Vault')
    setMockInvokeBehavior({
      createEmptyVault: ({ targetPath }) => targetPath,
    })

    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.handleCreateEmptyVault()
    })

    expect(mockInvokeFn).toHaveBeenCalledWith('create_empty_vault', { targetPath: '/Users/luca/New Vault' })
    expect(result.current.vaultPath).toBe('/Users/luca/New Vault')
    expect(result.current.allVaults.some(v => v.path === '/Users/luca/New Vault')).toBe(true)
    expect(onToast).toHaveBeenCalledWith('Vault "New Vault" created and opened')
  })

  it('shows a friendly toast when empty-vault creation targets a non-empty folder', async () => {
    const { pickFolder } = await import('../utils/vault-dialog')
    vi.mocked(pickFolder).mockResolvedValue('/Users/luca/Busy Folder')
    setMockInvokeBehavior({
      createEmptyVault: () => Promise.reject('Choose an empty folder to create a new vault'),
    })

    const { result } = await renderLoadedVaultSwitcher()

    await act(async () => {
      await result.current.handleCreateEmptyVault()
    })

    expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
    expect(onToast).toHaveBeenCalledWith('Choose an empty folder to create a new vault')
  })

  describe('removeVault', () => {
    it('removes an extra vault from the list', async () => {
      mockVaultListStore = {
        vaults: [{ label: 'Work', path: '/work/vault' }],
        active_vault: null,
        hidden_defaults: [],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      expect(result.current.allVaults).toHaveLength(2) // default + Work

      act(() => {
        result.current.removeVault('/work/vault')
      })

      expect(result.current.allVaults.some(v => v.path === '/work/vault')).toBe(false)
      expect(onToast).toHaveBeenCalledWith('Vault "Work" removed from list')
    })

    it('hides a default vault instead of deleting it', async () => {
      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      const defaultPath = DEFAULT_VAULTS[0].path
      expect(result.current.allVaults.some(v => v.path === defaultPath)).toBe(true)

      act(() => {
        result.current.removeVault(defaultPath)
      })

      expect(result.current.allVaults.some(v => v.path === defaultPath)).toBe(false)
      expect(result.current.isGettingStartedHidden).toBe(true)
    })

    it('switches to another vault when removing the active vault', async () => {
      mockVaultListStore = {
        vaults: [{ label: 'Work', path: '/work/vault' }],
        active_vault: '/work/vault',
        hidden_defaults: [],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      expect(result.current.vaultPath).toBe('/work/vault')

      act(() => {
        result.current.removeVault('/work/vault')
      })

      // Should switch to the default vault
      expect(result.current.vaultPath).toBe(DEFAULT_VAULTS[0].path)
    })

    it.each([
      ['/docs/vault', 'Docs', 'Docs'],
      ['C:\\Users\\me\\Documents\\My Vault', 'C:\\Users\\me\\Documents\\My Vault', 'My Vault'],
    ])('shows the folder name in the removal toast', async (path, label, expectedLabel) => {
      mockVaultListStore = {
        vaults: [{ label, path }],
        active_vault: null,
        hidden_defaults: [],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      act(() => {
        result.current.removeVault(path)
      })

      expect(onToast).toHaveBeenCalledWith(`Vault "${expectedLabel}" removed from list`)
    })

    it.each(['', '///', '\\\\'])('uses the workspace fallback for malformed removed path %j', async (path) => {
      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      act(() => {
        result.current.removeVault(path)
      })

      expect(onToast).toHaveBeenCalledWith('Vault "Workspace" removed from list')
    })

    it('persists hidden_defaults when removing a default vault', async () => {
      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      // Add another vault first so we're not removing the last one
      act(() => {
        result.current.handleVaultCloned('/other/vault', 'Other')
      })

      act(() => {
        result.current.removeVault(DEFAULT_VAULTS[0].path)
      })

      await waitFor(() => {
        expect(mockInvokeFn).toHaveBeenCalledWith('save_vault_list', expect.objectContaining({
          list: expect.objectContaining({
            hidden_defaults: [DEFAULT_VAULTS[0].path],
          }),
        }))
      })
    })
  })

  describe('restoreGettingStarted', () => {
    it('un-hides the Getting Started vault', async () => {
      setWorkVaultWithHiddenGettingStarted()

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      expect(result.current.isGettingStartedHidden).toBe(true)

      await act(async () => {
        await result.current.restoreGettingStarted()
      })

      expect(result.current.isGettingStartedHidden).toBe(false)
      expect(result.current.allVaults.some(v => v.path === expectedDefaultVaultPath)).toBe(true)
    })

    it('switches to the Getting Started vault after restoring', async () => {
      setWorkVaultWithHiddenGettingStarted()

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      await act(async () => {
        await result.current.restoreGettingStarted()
      })

      expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
      expect(onToast).toHaveBeenCalledWith('Getting Started vault ready')
    })

    it('attempts to create vault on disk if it does not exist', async () => {
      setWorkVaultWithHiddenGettingStarted()
      setMockInvokeBehavior({
        checkVaultExists: false,
        createGettingStartedVault: ({ targetPath }) => targetPath,
      })

      const { result } = await renderLoadedVaultSwitcher()

      await act(async () => {
        await result.current.restoreGettingStarted()
      })

      expect(mockInvokeFn).toHaveBeenCalledWith('check_vault_exists', { path: expectedDefaultVaultPath })
      expect(mockInvokeFn).toHaveBeenCalledWith('create_getting_started_vault', { targetPath: expectedDefaultVaultPath })
    })

    it('shows a friendly toast and keeps the hidden vault hidden when cloning fails', async () => {
      setWorkVaultWithHiddenGettingStarted()
      setMockInvokeBehavior({
        checkVaultExists: false,
        createGettingStartedVault: () => Promise.reject('git clone failed: fatal: unable to access'),
      })

      const { result } = await renderLoadedVaultSwitcher()

      await act(async () => {
        await result.current.restoreGettingStarted()
      })

      expect(result.current.vaultPath).toBe('/work/vault')
      expect(result.current.isGettingStartedHidden).toBe(true)
      expect(onToast).toHaveBeenCalledWith('Getting Started requires internet. Clone it later.')
    })
  })

  describe('default vault path', () => {
    it('does not contain CI runner paths', () => {
      // Regression: production builds must never bake in the CI runner's absolute path
      expect(DEFAULT_VAULTS[0].path).not.toContain('/Users/runner/')
      expect(DEFAULT_VAULTS[0].path).not.toContain('/home/runner/')
    })

    it('keeps persisted active vault when one exists', async () => {
      const persistedPath = '/Users/luca/MyVault'
      mockVaultListStore = {
        vaults: [{ label: 'My Vault', path: persistedPath }],
        active_vault: persistedPath,
        hidden_defaults: [],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      expect(result.current.vaultPath).toBe(persistedPath)
    })

    it('treats a remembered default vault as unselected when it is the only vault', async () => {
      mockVaultListStore = {
        vaults: [],
        active_vault: expectedDefaultVaultPath,
        hidden_defaults: [],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })

      expect(result.current.vaultPath).toBe(expectedDefaultVaultPath)
      expect(result.current.selectedVaultPath).toBeNull()
    })
  })

  describe('isGettingStartedHidden', () => {
    it('is false by default', async () => {
      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })
      expect(result.current.isGettingStartedHidden).toBe(false)
    })

    it('is true when Getting Started path is in hidden_defaults', async () => {
      mockVaultListStore = {
        vaults: [],
        active_vault: null,
        hidden_defaults: [expectedDefaultVaultPath],
      }

      const { result } = renderHook(() => useVaultSwitcher({ onSwitch, onToast }))
      await waitFor(() => { expect(result.current.loaded).toBe(true) })
      expect(result.current.isGettingStartedHidden).toBe(true)
    })
  })
})
