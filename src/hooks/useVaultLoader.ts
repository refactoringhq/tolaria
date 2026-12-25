import { useCallback, useEffect, useRef, useState } from 'react'
import type { FolderNode, ModifiedFile, NoteStatus, VaultEntry, ViewFile } from '../types'
import type { VaultOption } from '../components/status-bar/types'
import { hasVaultPath, tauriCall } from './vaultLoaderCommands'
import { isNoteWindow } from '../utils/windowMode'
import { useVaultEntriesStaleReload } from '../lib/vaultEntriesStale'
import { useUnavailableVaultState } from './useUnavailableVaultState'
import { useInitialVaultLoad } from './useInitialVaultLoad'
import { useEntryMutations, useGitLoaders } from './useVaultLoaderEntryActions'
import { useGitignoredVisibilityReloads, useVaultChromeReloadEffect, useVaultReloads } from './useVaultLoaderReloads'
import { useWorkspaceEntrySync } from './useVaultWorkspaceEntrySync'
import {
  resolveNoteStatus,
  useCoalescedAsyncTask,
  useCurrentVaultPathGuard,
  useNewNoteTracker,
  usePendingSaveTracker,
  useUnsavedTracker,
} from './vaultLoaderTrackers'

export { resolveNoteStatus } from './vaultLoaderTrackers'

function useModifiedFilesLoader(
  vaultPath: string,
  isCurrentVaultPath: (path: string) => boolean,
  enabled: boolean,
) {
  const [modifiedFiles, setModifiedFiles] = useState<ModifiedFile[]>([])
  const [modifiedFilesError, setModifiedFilesError] = useState<string | null>(null)

  const runModifiedFilesLoad = useCallback(async () => {
    const path = vaultPath
    setModifiedFilesError(null)

    if (!hasVaultPath({ vaultPath: path })) {
      setModifiedFiles([])
      return
    }

    try {
      const files = await tauriCall<ModifiedFile[]>({
        command: 'get_modified_files',
        tauriArgs: { vaultPath: path, includeStats: false },
        mockArgs: {},
      })
      if (isCurrentVaultPath(path)) setModifiedFiles(files)
    } catch (err) {
      if (!isCurrentVaultPath(path)) return
      const message = typeof err === 'string' ? err : 'Failed to load changes'
      console.warn('Failed to load modified files:', err)
      setModifiedFilesError(message)
      setModifiedFiles([])
    }
  }, [vaultPath, isCurrentVaultPath])

  const loadModifiedFiles = useCoalescedAsyncTask(runModifiedFilesLoad)

  useEffect(() => {
    if (enabled) loadModifiedFiles()
  }, [enabled, loadModifiedFiles])

  return {
    modifiedFiles,
    modifiedFilesError,
    setModifiedFiles,
    setModifiedFilesError,
    loadModifiedFiles,
  }
}

function useVaultState(vaultPath: string, loadModifiedFiles: boolean) {
  const [entries, setEntries] = useState<VaultEntry[]>([])
  const [folders, setFolders] = useState<FolderNode[]>([])
  const [hasCompletedInitialLoad, setHasCompletedInitialLoad] = useState(false)
  const [isLoading, setIsLoading] = useState(() => hasVaultPath({ vaultPath }))
  const [views, setViews] = useState<ViewFile[]>([])
  const tracker = useNewNoteTracker()
  const pendingSave = usePendingSaveTracker()
  const unsaved = useUnsavedTracker()
  const isCurrentVaultPath = useCurrentVaultPathGuard(vaultPath)
  const modified = useModifiedFilesLoader(vaultPath, isCurrentVaultPath, loadModifiedFiles)

  return {
    entries,
    folders,
    hasCompletedInitialLoad,
    isCurrentVaultPath,
    isLoading,
    modified,
    pendingSave,
    setEntries,
    setFolders,
    setHasCompletedInitialLoad,
    setIsLoading,
    setViews,
    tracker,
    unsaved,
    views,
  }
}

function useVaultUnavailable(vaultPath: string, state: ReturnType<typeof useVaultState>) {
  const { isCurrentVaultPath, modified, setEntries, setFolders, setIsLoading, setViews, tracker, unsaved } = state

  return useUnavailableVaultState({
    clearNewPaths: tracker.clear,
    clearUnsaved: unsaved.clearAll,
    isCurrentVaultPath,
    setEntries,
    setFolders,
    setIsLoading,
    setModifiedFiles: modified.setModifiedFiles,
    setModifiedFilesError: modified.setModifiedFilesError,
    setViews,
    vaultPath,
  })
}

interface VaultLoaderStartupOptions {
  defaultWorkspacePath?: string | null
  folderVaults?: VaultOption[]
  reloadIfEmpty: boolean
  setInitialFolders: (folders: FolderNode[]) => void
  state: ReturnType<typeof useVaultState>
  unavailableVault: ReturnType<typeof useVaultUnavailable>
  vaultPath: string
  vaultReloads: ReturnType<typeof useVaultReloads>
  vaults?: VaultOption[]
}

function useVaultLoaderStartup(options: VaultLoaderStartupOptions) {
  const {
    defaultWorkspacePath,
    folderVaults,
    reloadIfEmpty,
    setInitialFolders,
    state,
    unavailableVault,
    vaultPath,
    vaultReloads,
    vaults,
  } = options

  const isWorkspacePathLoaded = useWorkspaceEntrySync({
    defaultWorkspacePath,
    entries: state.entries,
    isCurrentVaultPath: state.isCurrentVaultPath,
    isLoading: state.isLoading,
    setEntries: state.setEntries,
    vaultPath,
    vaults,
  })

  useInitialVaultLoad({
    handleVaultAvailable: unavailableVault.markVaultAvailable,
    handleVaultUnavailable: unavailableVault.markVaultUnavailable,
    vaultPath,
    vaults,
    forceReload: false,
    reloadIfEmpty,
    folderVaults,
    defaultWorkspacePath,
    isWorkspacePathLoaded,
    tracker: state.tracker,
    unsaved: state.unsaved,
    isCurrentVaultPath: state.isCurrentVaultPath,
    resetReloading: vaultReloads.resetReloading,
    setEntries: state.setEntries,
    setFolders: setInitialFolders,
    setHasCompletedInitialLoad: state.setHasCompletedInitialLoad,
    setIsLoading: state.setIsLoading,
    setModifiedFiles: state.modified.setModifiedFiles,
    setModifiedFilesError: state.modified.setModifiedFilesError,
    setViews: state.setViews,
  })
}

function useInitialFolderSetter(folderVaults: VaultOption[] | undefined, setFolders: (folders: FolderNode[]) => void) {
  const folderVaultsRef = useRef(folderVaults)

  useEffect(() => {
    folderVaultsRef.current = folderVaults
  }, [folderVaults])

  return useCallback((nextFolders: FolderNode[]) => {
    if ((folderVaultsRef.current?.length ?? 0) === 0) setFolders(nextFolders)
  }, [setFolders])
}

interface VaultLoaderResultOptions {
  entryMutations: ReturnType<typeof useEntryMutations>
  gitLoaders: ReturnType<typeof useGitLoaders>
  state: ReturnType<typeof useVaultState>
  unavailableVault: ReturnType<typeof useVaultUnavailable>
  vaultReloads: ReturnType<typeof useVaultReloads>
}

function useVaultLoaderResult({
  entryMutations,
  gitLoaders,
  state,
  unavailableVault,
  vaultReloads,
}: VaultLoaderResultOptions) {
  const { modified, pendingSave, tracker, unsaved } = state
  const getNoteStatus = useCallback((path: string): NoteStatus =>
    resolveNoteStatus({
      path,
      newPaths: tracker.newPaths,
      modifiedFiles: modified.modifiedFiles,
      pendingSavePaths: pendingSave.pendingSavePaths,
      unsavedPaths: unsaved.unsavedPaths,
    }), [tracker.newPaths, modified.modifiedFiles, pendingSave.pendingSavePaths, unsaved.unsavedPaths])

  return {
    entries: state.entries,
    folders: state.folders,
    hasCompletedInitialLoad: state.hasCompletedInitialLoad,
    isLoading: state.isLoading,
    isReloading: vaultReloads.isReloading,
    views: state.views,
    modifiedFiles: modified.modifiedFiles,
    modifiedFilesError: modified.modifiedFilesError,
    unavailableVaultPath: unavailableVault.unavailableVaultPath,
    ...entryMutations,
    loadModifiedFiles: modified.loadModifiedFiles,
    ...gitLoaders,
    getNoteStatus,
    reloadVault: vaultReloads.reloadVault,
    reloadFolders: vaultReloads.reloadFolders,
    reloadViews: vaultReloads.reloadViews,
    markVaultUnavailable: unavailableVault.markVaultUnavailable,
    addPendingSave: pendingSave.addPendingSave,
    removePendingSave: pendingSave.removePendingSave,
    unsavedPaths: unsaved.unsavedPaths,
    trackUnsaved: unsaved.trackUnsaved,
    clearUnsaved: unsaved.clearUnsaved,
  }
}

type VaultLoaderOptionalArgs = [
  vaults?: VaultOption[],
  defaultWorkspacePath?: string | null,
  folderVaults?: VaultOption[],
  options?: { loadModifiedFiles?: boolean },
]

export function useVaultLoader(vaultPath: string, ...optionalArgs: VaultLoaderOptionalArgs) {
  const [vaults, defaultWorkspacePath, folderVaults, options = {}] = optionalArgs
  const state = useVaultState(vaultPath, options.loadModifiedFiles !== false)
  const setInitialFolders = useInitialFolderSetter(folderVaults, state.setFolders)
  const entryMutations = useEntryMutations(state.setEntries, state.tracker.trackNew)
  const gitLoaders = useGitLoaders(vaultPath)
  const unavailableVault = useVaultUnavailable(vaultPath, state)
  const vaultReloads = useVaultReloads({
    handleVaultAvailable: unavailableVault.markVaultAvailable,
    handleVaultUnavailable: unavailableVault.markVaultUnavailable,
    defaultWorkspacePath,
    folderVaults,
    vaultPath,
    vaults,
    isCurrentVaultPath: state.isCurrentVaultPath,
    loadModifiedFiles: state.modified.loadModifiedFiles,
    setEntries: state.setEntries,
    setFolders: state.setFolders,
    setViews: state.setViews,
  })

  useGitignoredVisibilityReloads(vaultReloads)
  useVaultEntriesStaleReload(vaultReloads.reloadVault)
  useVaultChromeReloadEffect(vaultPath, vaultReloads.reloadFolders, vaultReloads.reloadViews)

  useVaultLoaderStartup({
    defaultWorkspacePath,
    folderVaults,
    reloadIfEmpty: !isNoteWindow(),
    setInitialFolders,
    state,
    unavailableVault,
    vaultPath,
    vaultReloads,
    vaults,
  })

  return useVaultLoaderResult({ entryMutations, gitLoaders, state, unavailableVault, vaultReloads })
}
