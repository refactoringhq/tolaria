import { useCallback, useEffect, useMemo, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react'
import type { VaultEntry } from '../types'
import type { VaultOption } from '../components/status-bar/types'
import { hasVaultPath } from './vaultLoaderCommands'
import {
  loadedWorkspacePathsFromEntries,
  pruneEntriesOutsideWorkspaceSet,
  retagEntriesForWorkspaceMetadata,
  uniqueWorkspacePathsFromVaults,
  workspacePathSetKey,
} from './vaultWorkspaceEntries'
import { startProgressiveWorkspaceLoads } from './workspaceProgressiveLoader'

interface WorkspaceLoadRefs {
  initialLoadedVaultPathRef: MutableRefObject<string | null>
  loadedWorkspacePathsRef: MutableRefObject<Set<string>>
  loadingWorkspacePathsRef: MutableRefObject<Set<string>>
}

function useDesiredWorkspacePaths(vaultPath: string, vaults?: VaultOption[]) {
  const desiredWorkspacePaths = useMemo(
    () => uniqueWorkspacePathsFromVaults(vaultPath, vaults),
    [vaultPath, vaults],
  )
  const desiredWorkspaceKey = useMemo(
    () => workspacePathSetKey(desiredWorkspacePaths),
    [desiredWorkspacePaths],
  )
  return { desiredWorkspaceKey, desiredWorkspacePaths }
}

function useWorkspaceLoadRefs() {
  const loadedWorkspacePathsRef = useRef<Set<string>>(new Set())
  const loadingWorkspacePathsRef = useRef<Set<string>>(new Set())
  const initialLoadedVaultPathRef = useRef<string | null>(null)
  const isWorkspacePathLoaded = useCallback((path: string) => (
    path.trim().length > 0 && loadedWorkspacePathsRef.current.has(path)
  ), [])

  return {
    initialLoadedVaultPathRef,
    isWorkspacePathLoaded,
    loadedWorkspacePathsRef,
    loadingWorkspacePathsRef,
  }
}

function keepDesiredWorkspacePaths(
  paths: Set<string>,
  desiredWorkspacePaths: readonly string[],
): Set<string> {
  const desiredPathSet = new Set(desiredWorkspacePaths)
  return new Set([...paths].filter((path) => desiredPathSet.has(path)))
}

function usePrunedWorkspaceLoadRefs(
  {
    loadedWorkspacePathsRef,
    loadingWorkspacePathsRef,
  }: Pick<WorkspaceLoadRefs, 'loadedWorkspacePathsRef' | 'loadingWorkspacePathsRef'>,
  desiredWorkspaceKey: string,
  desiredWorkspacePaths: readonly string[],
) {
  useEffect(() => {
    void desiredWorkspaceKey
    loadedWorkspacePathsRef.current = keepDesiredWorkspacePaths(
      loadedWorkspacePathsRef.current,
      desiredWorkspacePaths,
    )
    loadingWorkspacePathsRef.current = keepDesiredWorkspacePaths(
      loadingWorkspacePathsRef.current,
      desiredWorkspacePaths,
    )
  }, [desiredWorkspaceKey, desiredWorkspacePaths, loadedWorkspacePathsRef, loadingWorkspacePathsRef])
}

function useInitialLoadedWorkspaceMarker({
  entries,
  initialLoadedVaultPathRef,
  isLoading,
  loadedWorkspacePathsRef,
  vaultPath,
  vaults,
}: {
  entries: VaultEntry[]
  initialLoadedVaultPathRef: MutableRefObject<string | null>
  isLoading: boolean
  loadedWorkspacePathsRef: MutableRefObject<Set<string>>
  vaultPath: string
  vaults?: VaultOption[]
}) {
  useEffect(() => {
    if (isLoading || !hasVaultPath({ vaultPath }) || initialLoadedVaultPathRef.current === vaultPath) return
    const inferFallbackWorkspacePath = !vaults?.length
    const loadedPaths = inferFallbackWorkspacePath && entries.length === 0
      ? []
      : loadedWorkspacePathsFromEntries(entries, vaultPath, { inferFallbackWorkspacePath })
    initialLoadedVaultPathRef.current = vaultPath
    loadedWorkspacePathsRef.current = new Set([
      ...loadedWorkspacePathsRef.current,
      ...loadedPaths,
    ])
  }, [entries, initialLoadedVaultPathRef, isLoading, loadedWorkspacePathsRef, vaultPath, vaults])
}

function useWorkspaceMetadataRetagEffect({
  defaultWorkspacePath,
  desiredWorkspaceKey,
  desiredWorkspacePaths,
  setEntries,
  vaultPath,
  vaults,
}: {
  defaultWorkspacePath?: string | null
  desiredWorkspaceKey: string
  desiredWorkspacePaths: readonly string[]
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>
  vaultPath: string
  vaults?: VaultOption[]
}) {
  useEffect(() => {
    void desiredWorkspaceKey
    if (!hasVaultPath({ vaultPath })) return

    setEntries((currentEntries) => retagEntriesForWorkspaceMetadata({
      defaultWorkspacePath,
      entries: pruneEntriesOutsideWorkspaceSet({
        desiredPaths: desiredWorkspacePaths,
        entries: currentEntries,
        fallbackVaultPath: vaultPath,
      }),
      fallbackVaultPath: vaultPath,
      vaults,
    }))
  }, [defaultWorkspacePath, desiredWorkspaceKey, desiredWorkspacePaths, setEntries, vaultPath, vaults])
}

function useMissingWorkspaceLoads(options: {
  defaultWorkspacePath?: string | null
  desiredWorkspaceKey: string
  desiredWorkspacePaths: readonly string[]
  isCurrentVaultPath: (path: string) => boolean
  isLoading: boolean
  loadedWorkspacePathsRef: MutableRefObject<Set<string>>
  loadingWorkspacePathsRef: MutableRefObject<Set<string>>
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>
  vaultPath: string
  vaults?: VaultOption[]
}) {
  const {
    defaultWorkspacePath,
    desiredWorkspaceKey,
    desiredWorkspacePaths,
    isCurrentVaultPath,
    isLoading,
    loadedWorkspacePathsRef,
    loadingWorkspacePathsRef,
    setEntries,
    vaultPath,
    vaults,
} = options
  useEffect(() => {
    void desiredWorkspaceKey
    if (!hasVaultPath({ vaultPath }) || !vaults?.length || isLoading) return

    startProgressiveWorkspaceLoads({
      defaultWorkspacePath,
      desiredWorkspacePaths,
      isCurrentVaultPath,
      loadedPaths: loadedWorkspacePathsRef.current,
      loadingPaths: loadingWorkspacePathsRef.current,
      setEntries,
      vaultPath,
      vaults,
    })
  }, [
    defaultWorkspacePath,
    desiredWorkspaceKey,
    desiredWorkspacePaths,
    isCurrentVaultPath,
    isLoading,
    loadedWorkspacePathsRef,
    loadingWorkspacePathsRef,
    setEntries,
    vaultPath,
    vaults
  ])
}

export function useWorkspaceEntrySync({
  defaultWorkspacePath,
  entries,
  isCurrentVaultPath,
  isLoading,
  setEntries,
  vaultPath,
  vaults,
}: {
  defaultWorkspacePath?: string | null
  entries: VaultEntry[]
  isCurrentVaultPath: (path: string) => boolean
  isLoading: boolean
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>
  vaultPath: string
  vaults?: VaultOption[]
}) {
  const { desiredWorkspaceKey, desiredWorkspacePaths } = useDesiredWorkspacePaths(vaultPath, vaults)
  const refs = useWorkspaceLoadRefs()

  usePrunedWorkspaceLoadRefs(refs, desiredWorkspaceKey, desiredWorkspacePaths)
  useInitialLoadedWorkspaceMarker({ entries, vaultPath, vaults, isLoading, ...refs })
  useWorkspaceMetadataRetagEffect({
    defaultWorkspacePath,
    desiredWorkspaceKey,
    desiredWorkspacePaths,
    setEntries,
    vaultPath,
    vaults,
  })
  useMissingWorkspaceLoads({
    defaultWorkspacePath,
    desiredWorkspaceKey,
    desiredWorkspacePaths,
    isCurrentVaultPath,
    isLoading,
    setEntries,
    vaultPath,
    vaults,
    ...refs,
  })

  return refs.isWorkspacePathLoaded
}
