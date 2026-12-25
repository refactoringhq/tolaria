import type { Dispatch, SetStateAction } from 'react'
import type { VaultEntry, FolderNode, ViewFile } from '../types'
import type { VaultOption } from '../components/status-bar/types'
import { checkVaultPathAvailability, loadStartupVaultData, loadVaultChrome } from './vaultLoaderCommands'
import {
  recordActiveVaultSnapshot,
  recordActiveVaultUsable,
  recordBackgroundReconciled,
  markStartupPhase,
} from '../lib/startupPerformance'
import { initialVaultsForPath, replaceLoadedWorkspaceEntries } from './vaultWorkspaceEntries'

interface InitialVaultLoadStateOptions {
  defaultWorkspacePath?: string | null
  folderVaults?: VaultOption[]
  handleVaultAvailable: (path: string) => void
  path: string
  forceReload: boolean, reloadIfEmpty: boolean
  handleVaultUnavailable: (path: string) => void
  isCurrentVaultPath: (path: string) => boolean
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>
  setFolders: (folders: FolderNode[]) => void
  setHasCompletedInitialLoad: (hasCompleted: boolean) => void
  setIsLoading: (isLoading: boolean) => void
  setViews: (views: ViewFile[]) => void
  vaults?: VaultOption[]
}

export interface InitialVaultChromeOptions extends Pick<
  InitialVaultLoadStateOptions,
  'defaultWorkspacePath' | 'folderVaults' | 'handleVaultUnavailable' | 'isCurrentVaultPath' | 'path' | 'setFolders' | 'setViews'
> {
  shouldApplyChrome: () => boolean
}

interface InitialVaultEntriesResult {
  entryCount: number
  source: 'scan' | 'snapshot'
  unavailable: boolean
}

export async function loadInitialVaultChromeState(options: InitialVaultChromeOptions): Promise<boolean> {
  const {
    defaultWorkspacePath,
    folderVaults,
    handleVaultUnavailable,
    isCurrentVaultPath,
    path,
    setFolders,
    setViews,
    shouldApplyChrome,
  } = options
  try {
    const { folders, views } = await loadVaultChrome({
      defaultWorkspacePath,
      vaultPath: path,
      vaults: folderVaults,
    })
    if (shouldApplyChrome()) {
      setFolders(folders)
      setViews(views)
    }
  } catch (err) {
    const unavailable = await handleUnavailableVaultPath({ handleVaultUnavailable, isCurrentVaultPath, path })
    if (unavailable) return true
    console.warn('Vault chrome load failed:', err)
  }
  return false
}

async function loadInitialVaultEntriesState(options: Pick<
  InitialVaultLoadStateOptions,
  'defaultWorkspacePath' | 'forceReload' | 'handleVaultAvailable' | 'handleVaultUnavailable' | 'isCurrentVaultPath' | 'path' | 'reloadIfEmpty' | 'setEntries' | 'vaults'
>): Promise<InitialVaultEntriesResult> {
  const { handleVaultAvailable, handleVaultUnavailable, isCurrentVaultPath, path, setEntries } = options

  try {
    markStartupPhase('vault_load_started')
    const { entries, reconciliation, source } = await loadStartupVaultData({
      vaultPath: path,
      vaults: initialVaultsForPath(path, options.vaults),
      defaultWorkspacePath: options.defaultWorkspacePath,
      forceReload: options.forceReload,
      reloadIfEmpty: options.reloadIfEmpty,
    })
    if (isCurrentVaultPath(path)) {
      if (source === 'snapshot') recordActiveVaultSnapshot(entries.length)
      handleVaultAvailable(path)
      setEntries((currentEntries) => replaceLoadedWorkspaceEntries({
        defaultWorkspacePath: options.defaultWorkspacePath,
        entries: currentEntries,
        fallbackVaultPath: path,
        loadedEntries: entries,
        vaults: options.vaults,
      }))
    }
    void reconciliation?.then((reconciledEntries) => {
      if (!isCurrentVaultPath(path)) return
      recordBackgroundReconciled(reconciledEntries.length)
      setEntries((currentEntries) => replaceLoadedWorkspaceEntries({
        defaultWorkspacePath: options.defaultWorkspacePath,
        entries: currentEntries,
        fallbackVaultPath: path,
        loadedEntries: reconciledEntries,
        vaults: options.vaults,
      }))
    }).catch((error: unknown) => {
      console.warn('Vault background reconciliation failed:', error)
    })
    return { entryCount: entries.length, source, unavailable: false }
  } catch (err) {
    const unavailable = await handleUnavailableVaultPath({ handleVaultUnavailable, isCurrentVaultPath, path })
    if (unavailable) return { entryCount: 0, source: 'scan', unavailable: true }
    console.warn('Vault scan failed:', err)
  }
  return { entryCount: 0, source: 'scan', unavailable: false }
}

export async function loadInitialVaultState(options: InitialVaultLoadStateOptions) {
  const { path, isCurrentVaultPath, setHasCompletedInitialLoad, setIsLoading } = options
  let vaultUnavailable = false
  const chromeLoad = loadInitialVaultChromeState({
    ...options,
    shouldApplyChrome: () => !vaultUnavailable && isCurrentVaultPath(path),
  })

  setIsLoading(true)
  const entriesResult = await loadInitialVaultEntriesState(options)
  vaultUnavailable = entriesResult.unavailable
  if (isCurrentVaultPath(path)) {
    setIsLoading(false)
    setHasCompletedInitialLoad(true)
    recordActiveVaultUsable(entriesResult.source, entriesResult.entryCount)
  }
  await chromeLoad
}

export async function handleUnavailableVaultPath(options: {
  handleVaultUnavailable: (path: string) => void
  isCurrentVaultPath: (path: string) => boolean
  path: string
}): Promise<boolean> {
  const { handleVaultUnavailable, isCurrentVaultPath, path } = options
  if (!isCurrentVaultPath(path)) return true

  const available = await checkVaultPathAvailability({ vaultPath: path })
  if (available !== false) return false
  if (isCurrentVaultPath(path)) handleVaultUnavailable(path)
  return true
}
