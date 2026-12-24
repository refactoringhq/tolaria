import { useCallback, useEffect, useRef, useState } from 'react'
import type { VaultEntry, FolderNode, ViewFile } from '../types'
import type { VaultOption } from '../components/status-bar/types'
import {
  GITIGNORED_VISIBILITY_CHANGED_EVENT,
  notifyGitignoredVisibilityApplied,
  type GitignoredVisibilityChangedEvent,
} from '../lib/gitignoredVisibilityEvents'
import { clearPrefetchCache } from './useTabManagement'
import {
  hasVaultPath,
  loadMountedVaultFolders,
  loadMountedVaultViews,
  loadVaultFolders,
  loadVaultViews,
  reloadVaultEntries,
} from './vaultLoaderCommands'
import { handleUnavailableVaultPath } from './vaultLoaderInitialState'
import { useCoalescedAsyncTask } from './vaultLoaderTrackers'

interface VaultReloadOptions {
  defaultWorkspacePath?: string | null
  folderVaults?: VaultOption[]
  handleVaultAvailable: (path: string) => void
  handleVaultUnavailable: (path: string) => void
  vaultPath: string
  isCurrentVaultPath: (path: string) => boolean
  loadModifiedFiles: () => Promise<void>
  setEntries: (entries: VaultEntry[]) => void
  setFolders: (folders: FolderNode[]) => void
  setViews: (views: ViewFile[]) => void
  vaults?: VaultOption[]
}

interface EntryReloadOptions extends VaultReloadOptions {
  beginReload: () => void
  finishReload: () => void
}

interface CollectionReloadOptions<T> {
  handleVaultUnavailable: (path: string) => void
  isCurrentVaultPath: (path: string) => boolean
  loadCollection: (options: { vaultPath: string }) => Promise<T[]>
  path: string
  setCollection: (items: T[]) => void
}

async function reloadVaultCollection<T>(options: CollectionReloadOptions<T>): Promise<T[]> {
  const { handleVaultUnavailable, isCurrentVaultPath, loadCollection, path, setCollection } = options
  if (!hasVaultPath({ vaultPath: path })) return []
  try {
    const items = await loadCollection({ vaultPath: path })
    if (!isCurrentVaultPath(path)) return []
    const nextItems = items ?? []
    setCollection(nextItems)
    return nextItems
  } catch {
    await handleUnavailableVaultPath({ handleVaultUnavailable, isCurrentVaultPath, path })
    return []
  }
}

function useFolderReload({
  folderVaults,
  handleVaultUnavailable,
  isCurrentVaultPath,
  setFolders,
  vaultPath,
}: Pick<VaultReloadOptions, 'defaultWorkspacePath' | 'folderVaults' | 'handleVaultUnavailable' | 'isCurrentVaultPath' | 'setFolders' | 'vaultPath'>) {
  return useCallback(() => reloadVaultCollection({
    handleVaultUnavailable,
    isCurrentVaultPath,
    loadCollection: folderVaults?.length
      ? (options) => loadMountedVaultFolders({ ...options, vaults: folderVaults })
      : loadVaultFolders,
    path: vaultPath,
    setCollection: setFolders,
  }), [folderVaults, handleVaultUnavailable, vaultPath, isCurrentVaultPath, setFolders])
}

function useEntryReload(options: EntryReloadOptions) {
  const {
    beginReload,
    finishReload,
    handleVaultAvailable,
    handleVaultUnavailable,
    isCurrentVaultPath,
    loadModifiedFiles,
    setEntries,
    vaultPath,
    vaults,
    defaultWorkspacePath,
} = options
  const runEntryReload = useCallback(async () => {
    const path = vaultPath
    if (!hasVaultPath({ vaultPath: path })) return [] as VaultEntry[]
    clearPrefetchCache()
    beginReload()
    try {
      const entries = await reloadVaultEntries({ vaultPath: path, vaults, defaultWorkspacePath })
      if (!isCurrentVaultPath(path)) return [] as VaultEntry[]
      handleVaultAvailable(path)
      setEntries(entries)
      void loadModifiedFiles()
      return entries
    } catch (err) {
      if (await handleUnavailableVaultPath({ handleVaultUnavailable, isCurrentVaultPath, path })) return [] as VaultEntry[]
      console.warn('Vault reload failed:', err)
      return [] as VaultEntry[]
    } finally {
      finishReload()
    }
  }, [handleVaultAvailable, handleVaultUnavailable, vaultPath, vaults, defaultWorkspacePath, beginReload, finishReload, loadModifiedFiles, isCurrentVaultPath, setEntries])

  return useCoalescedAsyncTask(runEntryReload)
}

function useViewReload({
  defaultWorkspacePath,
  folderVaults,
  handleVaultUnavailable,
  isCurrentVaultPath,
  setViews,
  vaultPath,
}: Pick<VaultReloadOptions, 'defaultWorkspacePath' | 'folderVaults' | 'handleVaultUnavailable' | 'isCurrentVaultPath' | 'setViews' | 'vaultPath'>) {
  const defaultWorkspacePathRef = useRef(defaultWorkspacePath)

  useEffect(() => {
    defaultWorkspacePathRef.current = defaultWorkspacePath
  }, [defaultWorkspacePath])

  return useCallback(() => reloadVaultCollection({
    handleVaultUnavailable,
    isCurrentVaultPath,
    loadCollection: folderVaults?.length
      ? (options) => loadMountedVaultViews({ ...options, defaultWorkspacePath: defaultWorkspacePathRef.current, vaults: folderVaults })
      : loadVaultViews,
    path: vaultPath,
    setCollection: setViews,
  }), [folderVaults, handleVaultUnavailable, vaultPath, isCurrentVaultPath, setViews])
}

export function useVaultReloads(options: VaultReloadOptions) {
  const [activeReloads, setActiveReloads] = useState(0)
  const isReloading = activeReloads > 0
  const beginReload = useCallback(() => setActiveReloads((count) => count + 1), [])
  const finishReload = useCallback(() => setActiveReloads((count) => Math.max(0, count - 1)), [])
  const resetReloading = useCallback(() => setActiveReloads(0), [])
  const reloadFolders = useFolderReload(options)
  const reloadVault = useEntryReload({ ...options, beginReload, finishReload })
  const reloadViews = useViewReload(options)

  return { isReloading, reloadFolders, reloadVault, reloadViews, resetReloading }
}

export function useGitignoredVisibilityReloads(
  reloads: Pick<ReturnType<typeof useVaultReloads>, 'reloadFolders' | 'reloadVault' | 'reloadViews'>,
) {
  const { reloadFolders, reloadVault, reloadViews } = reloads

  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleVisibilityChanged = (event: Event) => {
      const { hide } = (event as GitignoredVisibilityChangedEvent).detail
      void Promise.all([
        reloadVault(),
        reloadFolders(),
        reloadViews(),
      ]).then(([entries]) => {
        notifyGitignoredVisibilityApplied(hide, entries)
      })
    }

    window.addEventListener(GITIGNORED_VISIBILITY_CHANGED_EVENT, handleVisibilityChanged)
    return () => {
      window.removeEventListener(GITIGNORED_VISIBILITY_CHANGED_EVENT, handleVisibilityChanged)
    }
  }, [reloadFolders, reloadVault, reloadViews])
}

export function useVaultChromeReloadEffect(
  vaultPath: string,
  reloadFoldersForCurrentVault: () => Promise<FolderNode[]>,
  reloadViewsForCurrentVault: () => Promise<ViewFile[]>,
) {
  useEffect(() => {
    if (!hasVaultPath({ vaultPath })) return
    void Promise.all([
      reloadFoldersForCurrentVault(),
      reloadViewsForCurrentVault(),
    ])
  }, [vaultPath, reloadFoldersForCurrentVault, reloadViewsForCurrentVault])
}
