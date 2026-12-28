import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { VaultOption } from '../components/status-bar/types'
import { saveVaultList } from '../utils/vaultListStore'
import { buildAllVaults } from '../utils/vaultCollections'
import { serializePersistedVaultSnapshot } from './useVaultRegistryRefresh'
import { STATIC_DEFAULT_PATH, tauriCall } from './vaultSwitcherDefaults'
import {
  applyInitialVaultTarget,
  applyResolvedDefaultPath,
  buildDefaultVaults,
  buildVisibleDefaultVaults,
  loadInitialVaultState,
  normalizeInitialSelectedVaultPath,
} from './vaultSwitcherInitialState'

export interface PersistedVaultState {
  defaultAvailable: boolean
  defaultPath: string
  defaultWorkspacePath: string | null
  extraVaults: VaultOption[]
  hiddenDefaults: string[]
  lastPersistedSnapshotRef: MutableRefObject<string | null>
  loaded: boolean
  selectedVaultPath: string | null
  setDefaultAvailable: Dispatch<SetStateAction<boolean>>
  setDefaultPath: Dispatch<SetStateAction<string>>
  setDefaultWorkspacePath: Dispatch<SetStateAction<string | null>>
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
  setHiddenDefaults: Dispatch<SetStateAction<string[]>>
  setLoaded: Dispatch<SetStateAction<boolean>>
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
  vaultPath: string
}

export interface VaultCollections {
  allVaults: VaultOption[]
  defaultVaults: VaultOption[]
  isGettingStartedHidden: boolean
}

type LoadedVaultState = Awaited<ReturnType<typeof loadInitialVaultState>>

type LoadedVaultStateSetters = Pick<
  PersistedVaultState,
  | 'lastPersistedSnapshotRef'
  | 'setDefaultAvailable'
  | 'setDefaultPath'
  | 'setDefaultWorkspacePath'
  | 'setExtraVaults'
  | 'setHiddenDefaults'
  | 'setSelectedVaultPath'
  | 'setVaultPath'
>

function selectedBridgeVaultPath(selectedVaultPath: string | null): string | null {
  const path = selectedVaultPath?.trim()
  return path ? path : null
}

export function useVaultCollections(
  defaultAvailable: boolean,
  defaultPath: string,
  hiddenDefaults: string[],
  extraVaults: VaultOption[],
): VaultCollections {
  const hiddenDefaultPaths = useMemo(() => hiddenDefaults ?? [], [hiddenDefaults])
  const defaultVaults = useMemo(
    () => buildDefaultVaults({ defaultAvailable, defaultPath }),
    [defaultAvailable, defaultPath],
  )
  const visibleDefaults = useMemo(
    () => buildVisibleDefaultVaults({ defaultVaults, hiddenDefaults: hiddenDefaultPaths }),
    [defaultVaults, hiddenDefaultPaths],
  )
  const allVaults = useMemo(
    () => buildAllVaults({ visibleDefaults, extraVaults, hiddenDefaults: hiddenDefaultPaths }),
    [extraVaults, hiddenDefaultPaths, visibleDefaults],
  )
  const isGettingStartedHidden = useMemo(
    () => hiddenDefaultPaths.includes(defaultPath),
    [defaultPath, hiddenDefaultPaths],
  )

  return { allVaults, defaultVaults, isGettingStartedHidden }
}

function applyLoadedVaultState(
  store: LoadedVaultStateSetters,
  onSwitchRef: MutableRefObject<() => void>,
  loadedState: LoadedVaultState,
) {
  const { activeVault, defaultAvailable, hasPersistedDefaultWorkspace, resolvedDefaultPath, vaults } = loadedState
  store.lastPersistedSnapshotRef.current = loadedState.persistedSnapshot
  store.setExtraVaults(vaults)
  store.setHiddenDefaults(loadedState.hiddenDefaults)
  store.setDefaultWorkspacePath(loadedState.defaultWorkspacePath ?? activeVault ?? null)
  applyResolvedDefaultPath({
    defaultAvailable,
    resolvedDefaultPath,
    setDefaultAvailable: store.setDefaultAvailable,
    setDefaultPath: store.setDefaultPath,
  })
  applyInitialVaultTarget({
    activeVault: normalizeInitialSelectedVaultPath(activeVault, resolvedDefaultPath, vaults, hasPersistedDefaultWorkspace),
    resolvedDefaultPath,
    setSelectedVaultPath: store.setSelectedVaultPath,
    setVaultPath: store.setVaultPath,
    onSwitchRef,
  })
}

function useLoadPersistedVaultState(store: PersistedVaultState, onSwitchRef: MutableRefObject<() => void>) {
  const {
    lastPersistedSnapshotRef, setDefaultAvailable, setDefaultPath, setDefaultWorkspacePath, setExtraVaults,
    setHiddenDefaults, setLoaded, setSelectedVaultPath, setVaultPath,
  } = store

  useEffect(() => {
    let cancelled = false
    const setters: LoadedVaultStateSetters = {
      lastPersistedSnapshotRef, setDefaultAvailable, setDefaultPath, setDefaultWorkspacePath, setExtraVaults,
      setHiddenDefaults, setSelectedVaultPath, setVaultPath,
    }

    loadInitialVaultState()
      .then((loadedState) => {
        if (!cancelled) applyLoadedVaultState(setters, onSwitchRef, loadedState)
      })
      .finally(() => {
        if (!cancelled) setLoaded(true)
      })

    return () => {
      cancelled = true
    }
  }, [
    lastPersistedSnapshotRef, onSwitchRef, setDefaultAvailable, setDefaultPath, setDefaultWorkspacePath,
    setExtraVaults, setHiddenDefaults, setLoaded, setSelectedVaultPath, setVaultPath,
  ])
}

function usePersistedVaultStorage(store: PersistedVaultState) {
  const { defaultWorkspacePath, extraVaults, hiddenDefaults, lastPersistedSnapshotRef, loaded, selectedVaultPath } =
    store

  useEffect(() => {
    if (!loaded) return

    const snapshot = serializePersistedVaultSnapshot(extraVaults, selectedVaultPath, hiddenDefaults, defaultWorkspacePath)

    if (lastPersistedSnapshotRef.current === snapshot) {
      return
    }

    saveVaultList(extraVaults, selectedVaultPath, hiddenDefaults, defaultWorkspacePath)
      .then(() => {
        lastPersistedSnapshotRef.current = snapshot
      })
      .catch((err) => {
        console.warn('Failed to persist vault list:', err)
      })
  }, [defaultWorkspacePath, extraVaults, hiddenDefaults, lastPersistedSnapshotRef, loaded, selectedVaultPath])
}

export function usePersistedVaultState(onSwitchRef: MutableRefObject<() => void>): PersistedVaultState {
  const [vaultPath, setVaultPath] = useState(STATIC_DEFAULT_PATH)
  const [selectedVaultPath, setSelectedVaultPath] = useState<string | null>(null)
  const [defaultWorkspacePath, setDefaultWorkspacePath] = useState<string | null>(null)
  const [extraVaults, setExtraVaults] = useState<VaultOption[]>([])
  const [hiddenDefaults, setHiddenDefaults] = useState<string[]>([])
  const [defaultAvailable, setDefaultAvailable] = useState(false)
  const lastPersistedSnapshotRef = useRef<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [defaultPath, setDefaultPath] = useState(STATIC_DEFAULT_PATH)

  const store: PersistedVaultState = {
    defaultAvailable,
    defaultPath,
    defaultWorkspacePath,
    extraVaults,
    hiddenDefaults,
    lastPersistedSnapshotRef,
    loaded,
    selectedVaultPath,
    setDefaultAvailable,
    setDefaultPath,
    setDefaultWorkspacePath,
    setExtraVaults,
    setHiddenDefaults,
    setLoaded,
    setSelectedVaultPath,
    setVaultPath,
    vaultPath,
  }

  useLoadPersistedVaultState(store, onSwitchRef)
  usePersistedVaultStorage(store)

  return store
}

export function useMcpBridgeVaultSync(loaded: boolean, selectedVaultPath: string | null) {
  useEffect(() => {
    if (!loaded) return

    tauriCall<string>('sync_mcp_bridge_vault', {
      vaultPath: selectedBridgeVaultPath(selectedVaultPath),
    }).catch((err) => {
      console.warn('Failed to sync MCP bridge vault:', err)
    })
  }, [loaded, selectedVaultPath])
}
