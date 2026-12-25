import { useEffect, useRef } from 'react'
import { useVaultRegistryRefresh } from './useVaultRegistryRefresh'
import { useVaultActions } from './useVaultSwitcherActions'
import { useMcpBridgeVaultSync, usePersistedVaultState, useVaultCollections } from './useVaultSwitcherPersistence'

export type { PersistedVaultList } from '../utils/vaultListStore'
export { DEFAULT_VAULTS, GETTING_STARTED_LABEL } from './vaultSwitcherDefaults'

interface UseVaultSwitcherOptions {
  onSwitch: () => void
  onToast: (msg: string) => void
}

function useLatestVaultSwitcherCallbacks(onSwitch: () => void, onToast: (message: string) => void) {
  const onSwitchRef = useRef(onSwitch)
  const onToastRef = useRef(onToast)
  useEffect(() => {
    onSwitchRef.current = onSwitch
    onToastRef.current = onToast
  })
  return { onSwitchRef, onToastRef }
}

/** Manages vault path, extra vaults, switching, cloning, and local folder opening.
 *  Vault list and active vault are persisted via Tauri backend to survive app updates. */
export function useVaultSwitcher({ onSwitch, onToast }: UseVaultSwitcherOptions) {
  const { onSwitchRef, onToastRef } = useLatestVaultSwitcherCallbacks(onSwitch, onToast)
  const persistedState = usePersistedVaultState(onSwitchRef)
  const refreshVaultRegistry = useVaultRegistryRefresh({
    lastPersistedSnapshotRef: persistedState.lastPersistedSnapshotRef,
    setExtraVaults: persistedState.setExtraVaults,
  })
  const { defaultAvailable, defaultPath, defaultWorkspacePath, extraVaults, hiddenDefaults, loaded, selectedVaultPath, vaultPath } =
    persistedState
  const collections = useVaultCollections(defaultAvailable, defaultPath, hiddenDefaults, extraVaults)
  useMcpBridgeVaultSync(loaded, selectedVaultPath)
  const actions = useVaultActions({ ...persistedState, ...collections, onSwitchRef, onToastRef })

  return {
    allVaults: collections.allVaults,
    defaultPath,
    defaultWorkspacePath,
    handleCreateEmptyVault: actions.handleCreateEmptyVault,
    handleOpenLocalFolder: actions.handleOpenLocalFolder,
    handleVaultCloned: actions.handleVaultCloned,
    isGettingStartedHidden: collections.isGettingStartedHidden,
    loaded,
    registerVaultSelection: actions.registerVaultSelection,
    refreshVaultRegistry,
    removeVault: actions.removeVault,
    reorderVaults: actions.reorderVaults,
    restoreGettingStarted: actions.restoreGettingStarted,
    setDefaultWorkspace: actions.setDefaultWorkspace,
    selectedVaultPath,
    syncVaultSelection: actions.syncVaultSelection,
    switchVault: actions.switchVault,
    updateWorkspaceIdentity: actions.updateWorkspaceIdentity,
    vaultPath,
  }
}
