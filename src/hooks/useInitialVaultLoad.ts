import { useEffect, useMemo, useRef, type Dispatch, type SetStateAction } from 'react'
import type { VaultEntry, FolderNode, ModifiedFile, ViewFile } from '../types'
import type { VaultOption } from '../components/status-bar/types'
import { clearPrefetchCache } from './useTabManagement'
import { hasVaultPath } from './vaultLoaderCommands'
import { loadInitialVaultChromeState, loadInitialVaultState } from './vaultLoaderInitialState'
import type { useNewNoteTracker, useUnsavedTracker } from './vaultLoaderTrackers'
import { resetVaultState } from './vaultStateReset'
import { uniqueWorkspacePathsFromVaults, workspacePathSetKey } from './vaultWorkspaceEntries'

interface InitialVaultLoadOptions {
  defaultWorkspacePath?: string | null
  folderVaults?: VaultOption[]
  forceReload: boolean, reloadIfEmpty: boolean
  handleVaultAvailable: (path: string) => void
  handleVaultUnavailable: (path: string) => void
  isWorkspacePathLoaded: (path: string) => boolean
  vaultPath: string
  vaults?: VaultOption[]
  tracker: ReturnType<typeof useNewNoteTracker>
  unsaved: ReturnType<typeof useUnsavedTracker>
  isCurrentVaultPath: (path: string) => boolean
  resetReloading: () => void
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>
  setFolders: (folders: FolderNode[]) => void
  setHasCompletedInitialLoad: (hasCompleted: boolean) => void
  setIsLoading: (isLoading: boolean) => void
  setModifiedFiles: (files: ModifiedFile[]) => void
  setModifiedFilesError: (message: string | null) => void
  setViews: (views: ViewFile[]) => void
}

interface InitialVaultLoadSnapshot {
  defaultWorkspacePath?: string | null
  forceReload: boolean, reloadIfEmpty: boolean
  vaults?: VaultOption[]
}

interface InitialVaultLoadEffectOptions extends Omit<
  InitialVaultLoadOptions,
  'forceReload' | 'isWorkspacePathLoaded' | 'reloadIfEmpty' | 'tracker' | 'unsaved' | 'vaults'
> {
  clearNewPaths: () => void
  clearUnsaved: () => void
}

function useInitialVaultLoadSnapshot(vaults: VaultOption[] | undefined, defaultWorkspacePath: string | null | undefined, forceReload: boolean, reloadIfEmpty: boolean) {
  const loadOptionsRef = useRef<InitialVaultLoadSnapshot>({ vaults, defaultWorkspacePath, forceReload, reloadIfEmpty })

  useEffect(() => {
    loadOptionsRef.current = { vaults, defaultWorkspacePath, forceReload, reloadIfEmpty }
  }, [defaultWorkspacePath, forceReload, reloadIfEmpty, vaults])

  return loadOptionsRef
}

function shouldReuseLoadedWorkspaceEntries(
  path: string,
  loadOptions: InitialVaultLoadSnapshot,
  isWorkspacePathLoaded: (path: string) => boolean,
): boolean {
  return !!loadOptions.vaults?.length && isWorkspacePathLoaded(path)
}

function resetInitialVaultLoadState(options: InitialVaultLoadEffectOptions, preserveWorkspaceEntries: boolean) {
  clearPrefetchCache()
  options.setViews([])
  resetVaultState({
    clearNewPaths: options.clearNewPaths,
    clearUnsaved: options.clearUnsaved,
    setEntries: preserveWorkspaceEntries ? () => {} : options.setEntries,
    setFolders: options.setFolders,
    setIsLoading: options.setIsLoading,
    setModifiedFiles: options.setModifiedFiles,
    setModifiedFilesError: options.setModifiedFilesError,
    setViews: preserveWorkspaceEntries ? () => {} : options.setViews,
  })
  options.resetReloading()
}

function startReusableWorkspaceChromeLoad(
  options: InitialVaultLoadEffectOptions,
  path: string,
  isActivePath: (candidate: string) => boolean,
) {
  void loadInitialVaultChromeState({
    handleVaultUnavailable: options.handleVaultUnavailable,
    isCurrentVaultPath: isActivePath,
    path,
    defaultWorkspacePath: options.defaultWorkspacePath,
    folderVaults: options.folderVaults,
    setFolders: options.setFolders,
    setViews: options.setViews,
    shouldApplyChrome: () => isActivePath(path),
  })
}

function startFreshInitialVaultLoad(
  options: InitialVaultLoadEffectOptions,
  path: string,
  loadOptions: InitialVaultLoadSnapshot,
  isActivePath: (candidate: string) => boolean,
) {
  void loadInitialVaultState({
    handleVaultAvailable: options.handleVaultAvailable,
    path,
    handleVaultUnavailable: options.handleVaultUnavailable,
    isCurrentVaultPath: isActivePath,
    vaults: loadOptions.vaults,
    folderVaults: options.folderVaults,
    defaultWorkspacePath: loadOptions.defaultWorkspacePath, forceReload: loadOptions.forceReload, reloadIfEmpty: loadOptions.reloadIfEmpty,
    setEntries: options.setEntries,
    setFolders: options.setFolders,
    setHasCompletedInitialLoad: options.setHasCompletedInitialLoad,
    setIsLoading: options.setIsLoading,
    setViews: options.setViews,
  })
}

function runInitialVaultLoadEffect(
  effectOptions: InitialVaultLoadEffectOptions,
  loadOptions: InitialVaultLoadSnapshot,
  isWorkspacePathLoaded: (path: string) => boolean,
): (() => void) | undefined {
  const path = effectOptions.vaultPath
  const reuseLoadedWorkspaceEntries = shouldReuseLoadedWorkspaceEntries(path, loadOptions, isWorkspacePathLoaded)
  const preserveWorkspaceEntries = reuseLoadedWorkspaceEntries || !!loadOptions.vaults?.length
  resetInitialVaultLoadState(effectOptions, preserveWorkspaceEntries)

  if (!hasVaultPath({ vaultPath: path })) return undefined

  let cancelled = false
  const isActivePath = (candidate: string) => !cancelled && effectOptions.isCurrentVaultPath(candidate)
  if (reuseLoadedWorkspaceEntries) {
    startReusableWorkspaceChromeLoad(effectOptions, path, isActivePath)
  } else {
    startFreshInitialVaultLoad(effectOptions, path, loadOptions, isActivePath)
  }
  return () => { cancelled = true }
}

export function useInitialVaultLoad(options: InitialVaultLoadOptions) {
  const {
    handleVaultAvailable, handleVaultUnavailable, isWorkspacePathLoaded, vaultPath, tracker, unsaved, isCurrentVaultPath,
    resetReloading, setEntries, setFolders, setHasCompletedInitialLoad, setIsLoading, setModifiedFiles,
    setModifiedFilesError, setViews, vaults, defaultWorkspacePath, folderVaults, forceReload, reloadIfEmpty,
  } = options
  const loadOptionsRef = useInitialVaultLoadSnapshot(vaults, defaultWorkspacePath, forceReload, reloadIfEmpty)
  const loadOptionsKey = useMemo(
    () => workspacePathSetKey(uniqueWorkspacePathsFromVaults(vaultPath, vaults)),
    [vaultPath, vaults],
  )

  useEffect(() => {
    void loadOptionsKey
    const loadOptions = loadOptionsRef.current
    const effectOptions = {
      defaultWorkspacePath: loadOptions.defaultWorkspacePath, handleVaultAvailable, handleVaultUnavailable, isCurrentVaultPath,
      resetReloading,
      clearNewPaths: tracker.clear,
      clearUnsaved: unsaved.clearAll,
      setEntries, setFolders, setHasCompletedInitialLoad, setIsLoading, setModifiedFiles, setModifiedFilesError, setViews,
      vaultPath, folderVaults,
    }
    return runInitialVaultLoadEffect(effectOptions, loadOptions, isWorkspacePathLoaded)
  }, [
    handleVaultAvailable, handleVaultUnavailable, vaultPath, tracker.clear, unsaved.clearAll, isCurrentVaultPath,
    isWorkspacePathLoaded, resetReloading,
    setEntries, setFolders, setHasCompletedInitialLoad, setIsLoading, setModifiedFiles, setModifiedFilesError, setViews,
    loadOptionsRef, loadOptionsKey, folderVaults,
  ])
}
