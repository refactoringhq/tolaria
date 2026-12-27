import { useCallback } from 'react'
import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { VaultOption } from '../components/status-bar/types'
import { formatFolderPickerActionError, pickFolder } from '../utils/vault-dialog'
import { labelFromWorkspacePath } from '../utils/workspaces'
import { useVaultReorderAction } from './useVaultReorderAction'
import { useWorkspaceIdentityActions } from './useWorkspaceIdentityActions'
import type { PersistedVaultState, VaultCollections } from './useVaultSwitcherPersistence'
import { tauriCall } from './vaultSwitcherDefaults'
import {
  addVaultToList,
  applyRegisteredVaultSelection,
  buildRegisteredVaultSelection,
  formatCreateEmptyVaultError,
  getRemovedVaultLabel,
  registerVaultSelectionWith,
  removeVaultFromState,
  restoreGettingStartedVault,
  switchVaultPath,
  type RegisterVaultSelectionActionDeps,
  type RegisterVaultSelectionOptions,
  type RestoreGettingStartedOptions,
} from './vaultSwitcherSelection'

type ToastRef = MutableRefObject<(msg: string) => void>
type AddAndSwitch = (path: string, label: string) => void

export interface VaultActionOptions extends PersistedVaultState, VaultCollections {
  onSwitchRef: MutableRefObject<() => void>
  onToastRef: ToastRef
}

type SyncVaultSelectionOptions = Omit<
  RegisterVaultSelectionActionDeps,
  'defaultWorkspacePath' | 'lastPersistedSnapshotRef' | 'setDefaultWorkspacePath'
>

interface RemoveVaultActionOptions {
  defaultWorkspacePath: string | null
  defaultVaults: VaultOption[]
  extraVaults: VaultOption[]
  hiddenDefaults: string[]
  onSwitchRef: MutableRefObject<() => void>
  onToastRef: ToastRef
  setDefaultWorkspacePath: Dispatch<SetStateAction<string | null>>
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
  setHiddenDefaults: Dispatch<SetStateAction<string[]>>
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
  selectedVaultPath: string | null
  vaultPath: string
}

function useSwitchVaultAction(
  onSwitchRef: MutableRefObject<() => void>,
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>,
  setVaultPath: Dispatch<SetStateAction<string>>,
) {
  return useCallback(
    (path: string) => {
      switchVaultPath({ setSelectedVaultPath, setVaultPath, onSwitchRef, path })
    },
    [onSwitchRef, setSelectedVaultPath, setVaultPath],
  )
}

function useVaultClonedAction(addAndSwitch: AddAndSwitch, onToastRef: ToastRef) {
  return useCallback(
    (path: string, label: string) => {
      addAndSwitch(path, label)
      onToastRef.current(`Vault "${label}" cloned and opened`)
    },
    [addAndSwitch, onToastRef],
  )
}

function useRegisterVaultSelectionAction(functionOptions: RegisterVaultSelectionActionDeps) {
  const {
    defaultAvailable, defaultPath, defaultWorkspacePath, extraVaults, hiddenDefaults, lastPersistedSnapshotRef,
    onSwitchRef, setDefaultAvailable, setDefaultWorkspacePath, setExtraVaults, setHiddenDefaults,
    setSelectedVaultPath, setVaultPath,
  } = functionOptions
  return useCallback(
    (path: string, label: string, options: RegisterVaultSelectionOptions = {}) => registerVaultSelectionWith({
      defaultAvailable, defaultPath, defaultWorkspacePath, extraVaults, hiddenDefaults, lastPersistedSnapshotRef,
      onSwitchRef, setDefaultAvailable, setDefaultWorkspacePath, setExtraVaults, setHiddenDefaults,
      setSelectedVaultPath, setVaultPath,
    }, { label, options, path }),
    [
      defaultAvailable, defaultPath, defaultWorkspacePath, extraVaults, hiddenDefaults, lastPersistedSnapshotRef,
      onSwitchRef, setDefaultAvailable, setDefaultWorkspacePath, setExtraVaults, setHiddenDefaults,
      setSelectedVaultPath, setVaultPath,
    ],
  )
}

function useSyncVaultSelectionAction(options: SyncVaultSelectionOptions) {
  const {
    defaultAvailable, defaultPath, extraVaults, hiddenDefaults, onSwitchRef, setDefaultAvailable, setExtraVaults,
    setHiddenDefaults, setSelectedVaultPath, setVaultPath,
  } = options
  return useCallback(
    (path: string, label: string) => {
      const nextSelection = buildRegisteredVaultSelection({
        defaultAvailable, defaultPath, extraVaults, hiddenDefaults, label, path,
      })
      applyRegisteredVaultSelection({
        ...nextSelection,
        onSwitchRef, setDefaultAvailable, setExtraVaults, setHiddenDefaults, setSelectedVaultPath, setVaultPath,
      })
    },
    [
      defaultAvailable, defaultPath, extraVaults, hiddenDefaults, onSwitchRef, setDefaultAvailable, setExtraVaults,
      setHiddenDefaults, setSelectedVaultPath, setVaultPath,
    ],
  )
}

async function openLocalFolder(addAndSwitch: AddAndSwitch, onToastRef: ToastRef) {
  let path: string | null
  try {
    path = await pickFolder('Open vault folder')
  } catch (err) {
    onToastRef.current(formatFolderPickerActionError('Could not open vault folder', err))
    return
  }

  if (!path) return

  const label = labelFromWorkspacePath(path)
  addAndSwitch(path, label)
  onToastRef.current(`Vault "${label}" opened`)
}

function useOpenLocalFolderAction(addAndSwitch: AddAndSwitch, onToastRef: ToastRef) {
  return useCallback(() => openLocalFolder(addAndSwitch, onToastRef), [addAndSwitch, onToastRef])
}

async function createEmptyVault(addAndSwitch: AddAndSwitch, onToastRef: ToastRef) {
  let targetPath: string | null
  try {
    targetPath = await pickFolder('Choose where to create your vault')
  } catch (err) {
    onToastRef.current(formatFolderPickerActionError('Could not choose where to create your vault', err))
    return
  }

  try {
    if (!targetPath) return
    const vaultPath = await tauriCall<string>('create_empty_vault', {
      targetPath,
    })
    const label = labelFromWorkspacePath(vaultPath)
    addAndSwitch(vaultPath, label)
    onToastRef.current(`Vault "${label}" created and opened`)
  } catch (err) {
    onToastRef.current(formatCreateEmptyVaultError(err))
  }
}

function useCreateEmptyVaultAction(addAndSwitch: AddAndSwitch, onToastRef: ToastRef) {
  return useCallback(() => createEmptyVault(addAndSwitch, onToastRef), [addAndSwitch, onToastRef])
}

function removeVaultWith(options: RemoveVaultActionOptions, path: string) {
  const { defaultVaults, extraVaults, onToastRef } = options
  const isDefault = defaultVaults.some((vault) => vault.path === path)

  removeVaultFromState({ ...options, isDefault, removedPath: path })
  onToastRef.current(`Vault "${getRemovedVaultLabel({ path, defaultVaults, extraVaults })}" removed from list`)
}

function useRemoveVaultAction(options: RemoveVaultActionOptions) {
  const {
    defaultWorkspacePath, defaultVaults, extraVaults, hiddenDefaults, onSwitchRef, onToastRef, setExtraVaults,
    setDefaultWorkspacePath, setHiddenDefaults, setSelectedVaultPath, setVaultPath, selectedVaultPath, vaultPath,
  } = options
  return useCallback(
    (path: string) => removeVaultWith({
      defaultWorkspacePath, defaultVaults, extraVaults, hiddenDefaults, onSwitchRef, onToastRef, setExtraVaults,
      setDefaultWorkspacePath, setHiddenDefaults, setSelectedVaultPath, setVaultPath, selectedVaultPath, vaultPath,
    }, path),
    [
      defaultWorkspacePath, defaultVaults, extraVaults, hiddenDefaults, onSwitchRef, onToastRef, setExtraVaults,
      setDefaultWorkspacePath, setHiddenDefaults, setSelectedVaultPath, setVaultPath, selectedVaultPath, vaultPath,
    ],
  )
}

function useRestoreGettingStartedAction(options: RestoreGettingStartedOptions) {
  const { defaultPath, onToastRef, setDefaultAvailable, setHiddenDefaults, switchVault } = options

  return useCallback(() => {
    return restoreGettingStartedVault({
      defaultPath,
      onToastRef,
      setDefaultAvailable,
      setHiddenDefaults,
      switchVault,
    })
  }, [defaultPath, onToastRef, setDefaultAvailable, setHiddenDefaults, switchVault])
}

function useAddAndSwitchAction(
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>,
  switchVault: (path: string) => void,
) {
  return useCallback(
    (path: string, label: string) => {
      addVaultToList({ setExtraVaults, path, label })
      switchVault(path)
    },
    [setExtraVaults, switchVault],
  )
}

export function useVaultActions(options: VaultActionOptions) {
  const { allVaults, defaultPath, onSwitchRef, onToastRef, setDefaultAvailable, setDefaultWorkspacePath, setExtraVaults, setHiddenDefaults, setSelectedVaultPath, setVaultPath } = options
  const switchVault = useSwitchVaultAction(onSwitchRef, setSelectedVaultPath, setVaultPath)
  const workspaceIdentityActions = useWorkspaceIdentityActions({ setDefaultWorkspacePath, setExtraVaults })
  const addAndSwitch = useAddAndSwitchAction(setExtraVaults, switchVault)

  return {
    handleCreateEmptyVault: useCreateEmptyVaultAction(addAndSwitch, onToastRef),
    handleOpenLocalFolder: useOpenLocalFolderAction(addAndSwitch, onToastRef),
    handleVaultCloned: useVaultClonedAction(addAndSwitch, onToastRef),
    registerVaultSelection: useRegisterVaultSelectionAction(options),
    removeVault: useRemoveVaultAction(options),
    reorderVaults: useVaultReorderAction({ allVaults, setExtraVaults }),
    restoreGettingStarted: useRestoreGettingStartedAction({
      defaultPath, onToastRef, setDefaultAvailable, setHiddenDefaults, switchVault,
    }),
    setDefaultWorkspace: workspaceIdentityActions.setDefaultWorkspace,
    syncVaultSelection: useSyncVaultSelectionAction(options),
    switchVault,
    updateWorkspaceIdentity: workspaceIdentityActions.updateWorkspaceIdentity,
  }
}
