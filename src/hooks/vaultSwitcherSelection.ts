import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { VaultOption } from '../components/status-bar/types'
import { trackEvent } from '../lib/telemetry'
import { saveVaultList } from '../utils/vaultListStore'
import { labelFromWorkspacePath } from '../utils/workspaces'
import { serializePersistedVaultSnapshot } from './useVaultRegistryRefresh'
import { checkVaultAvailability, tauriCall } from './vaultSwitcherDefaults'

export interface RegisteredVaultSelection {
  nextDefaultAvailable: boolean
  nextExtraVaults: VaultOption[]
  nextHiddenDefaults: string[]
  nextSelectedVaultPath: string
}
export interface RegisterVaultSelectionOptions {
  verifyAvailability?: boolean
}
export interface RestoreGettingStartedOptions {
  defaultPath: string
  onToastRef: MutableRefObject<(msg: string) => void>
  setDefaultAvailable: Dispatch<SetStateAction<boolean>>
  setHiddenDefaults: Dispatch<SetStateAction<string[]>>
  switchVault: (path: string) => void
}
export interface RemainingVaultOptions {
  defaultVaults: VaultOption[]
  extraVaults: VaultOption[]
  hiddenDefaults: string[]
  isDefault: boolean
  removedPath: string
}
export interface RemoveVaultStateOptions extends RemainingVaultOptions {
  defaultWorkspacePath: string | null
  selectedVaultPath: string | null
  onSwitchRef: MutableRefObject<() => void>
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
  setDefaultWorkspacePath: Dispatch<SetStateAction<string | null>>
  setHiddenDefaults: Dispatch<SetStateAction<string[]>>
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
  vaultPath: string
}

function formatGettingStartedRestoreError(err: unknown): string {
  const message = typeof err === 'string' ? err : err instanceof Error ? err.message : `${err}`

  const networkErrors = ['unable to access', 'Could not resolve host', 'network', 'timed out']

  if (networkErrors.some((fragment) => message.includes(fragment))) {
    return 'Getting Started requires internet. Clone it later.'
  }

  return `Could not prepare Getting Started vault: ${message}`
}

export function formatCreateEmptyVaultError(err: unknown): string {
  const message = typeof err === 'string' ? err : err instanceof Error ? err.message : `${err}`

  if (message.includes('Choose an empty folder')) {
    return message
  }

  return `Could not create empty vault: ${message}`
}

async function ensureGettingStartedVaultReady(path: string): Promise<void> {
  const exists = await tauriCall<boolean>('check_vault_exists', { path })
  if (!exists) {
    await tauriCall<string>('create_getting_started_vault', {
      targetPath: path,
    })
  }
}

export function addVaultToList({
  setExtraVaults,
  path,
  label,
}: {
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
  path: string
  label: string
}) {
  setExtraVaults((previousVaults) => {
    const exists = previousVaults.some((vault) => vault.path === path)
    return exists ? previousVaults : [...previousVaults, { label, path, available: true, mounted: true }]
  })
}

function upsertAvailableVaultOption(extraVaults: VaultOption[], path: string, label: string): VaultOption[] {
  const existingVault = extraVaults.find((vault) => vault.path === path)
  if (!existingVault) {
    return [...extraVaults, { label, path, available: true, mounted: true }]
  }

  return extraVaults.map((vault) =>
    vault.path === path ? { ...vault, label: vault.label || label, available: true } : vault,
  )
}

export function buildRegisteredVaultSelection({
  defaultAvailable,
  defaultPath,
  extraVaults,
  hiddenDefaults,
  label,
  path,
}: {
  defaultAvailable: boolean
  defaultPath: string
  extraVaults: VaultOption[]
  hiddenDefaults: string[]
  label: string
  path: string
}): RegisteredVaultSelection {
  const isCanonicalDefaultVault = path === defaultPath && defaultPath.length > 0

  return {
    nextDefaultAvailable: isCanonicalDefaultVault ? true : defaultAvailable,
    nextExtraVaults: isCanonicalDefaultVault
      ? extraVaults.filter((vault) => vault.path !== path)
      : upsertAvailableVaultOption(extraVaults, path, label),
    nextHiddenDefaults: isCanonicalDefaultVault
      ? hiddenDefaults.filter((hiddenPath) => hiddenPath !== path)
      : hiddenDefaults,
    nextSelectedVaultPath: path,
  }
}

async function persistRegisteredVaultSelection({
  defaultWorkspacePath,
  hiddenDefaults,
  lastPersistedSnapshotRef,
  selectedVaultPath,
  vaults,
}: {
  defaultWorkspacePath: string | null
  hiddenDefaults: string[]
  lastPersistedSnapshotRef: MutableRefObject<string | null>
  selectedVaultPath: string
  vaults: VaultOption[]
}): Promise<void> {
  const nextSnapshot = serializePersistedVaultSnapshot(vaults, selectedVaultPath, hiddenDefaults, defaultWorkspacePath)
  await saveVaultList(vaults, selectedVaultPath, hiddenDefaults, defaultWorkspacePath)
  lastPersistedSnapshotRef.current = nextSnapshot
}

export function applyRegisteredVaultSelection(
  options: RegisteredVaultSelection & {
    onSwitchRef: MutableRefObject<() => void>
    setDefaultAvailable: Dispatch<SetStateAction<boolean>>
    setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
    setHiddenDefaults: Dispatch<SetStateAction<string[]>>
    setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
    setVaultPath: Dispatch<SetStateAction<string>>
  },
) {
  const { nextDefaultAvailable, nextExtraVaults, nextHiddenDefaults, nextSelectedVaultPath, onSwitchRef, setDefaultAvailable, setExtraVaults, setHiddenDefaults, setSelectedVaultPath, setVaultPath } = options
  setDefaultAvailable(nextDefaultAvailable)
  setExtraVaults(nextExtraVaults)
  setHiddenDefaults(nextHiddenDefaults)
  switchVaultPath({
    setSelectedVaultPath,
    setVaultPath,
    onSwitchRef,
    path: nextSelectedVaultPath,
  })
}

export function switchVaultPath({
  setSelectedVaultPath,
  setVaultPath,
  onSwitchRef,
  path,
}: {
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
  onSwitchRef: MutableRefObject<() => void>
  path: string
}) {
  trackEvent('vault_switched')
  setSelectedVaultPath(path)
  setVaultPath(path)
  onSwitchRef.current()
}

async function ensureVaultCanBeRegistered(path: string): Promise<void> {
  const exists = await checkVaultAvailability(path)
  if (!exists) throw new Error('Selected folder is not available')
}

export interface RegisterVaultSelectionActionDeps {
  defaultAvailable: boolean
  defaultPath: string
  defaultWorkspacePath: string | null
  extraVaults: VaultOption[]
  hiddenDefaults: string[]
  lastPersistedSnapshotRef: MutableRefObject<string | null>
  onSwitchRef: MutableRefObject<() => void>
  setDefaultAvailable: Dispatch<SetStateAction<boolean>>
  setDefaultWorkspacePath: Dispatch<SetStateAction<string | null>>
  setExtraVaults: Dispatch<SetStateAction<VaultOption[]>>
  setHiddenDefaults: Dispatch<SetStateAction<string[]>>
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
}

export interface VaultSelectionRequest {
  label: string
  options: RegisterVaultSelectionOptions
  path: string
}

export async function registerVaultSelectionWith(
  deps: RegisterVaultSelectionActionDeps,
  { label, options, path }: VaultSelectionRequest,
): Promise<void> {
  if (options.verifyAvailability !== false) {
    await ensureVaultCanBeRegistered(path)
  }

  const nextSelection = buildRegisteredVaultSelection({ ...deps, label, path })
  await persistRegisteredVaultSelection({
    defaultWorkspacePath: deps.defaultWorkspacePath ?? nextSelection.nextSelectedVaultPath,
    hiddenDefaults: nextSelection.nextHiddenDefaults,
    lastPersistedSnapshotRef: deps.lastPersistedSnapshotRef,
    selectedVaultPath: nextSelection.nextSelectedVaultPath,
    vaults: nextSelection.nextExtraVaults,
  })
  deps.setDefaultWorkspacePath((currentDefaultPath) => currentDefaultPath ?? nextSelection.nextSelectedVaultPath)
  applyRegisteredVaultSelection({ ...nextSelection, ...deps })
}

function listRemainingVaults({
  defaultVaults,
  extraVaults,
  hiddenDefaults,
  isDefault,
  removedPath,
}: RemainingVaultOptions) {
  const visibleDefaults = defaultVaults.filter(
    (vault) => vault.path !== removedPath && (!isDefault || !hiddenDefaults.includes(vault.path)),
  )

  return [...visibleDefaults, ...extraVaults.filter((vault) => vault.path !== removedPath)]
}

export function removeVaultFromState(options: RemoveVaultStateOptions) {
  const { defaultWorkspacePath, defaultVaults, extraVaults, hiddenDefaults, isDefault, onSwitchRef, removedPath, setExtraVaults, setDefaultWorkspacePath, setHiddenDefaults, setSelectedVaultPath, setVaultPath, selectedVaultPath, vaultPath } = options
  if (isDefault) {
    setHiddenDefaults((previousHidden) =>
      previousHidden.includes(removedPath) ? previousHidden : [...previousHidden, removedPath],
    )
    setExtraVaults((previousVaults) => previousVaults.filter((vault) => vault.path !== removedPath))
  } else {
    setExtraVaults((previousVaults) => previousVaults.filter((vault) => vault.path !== removedPath))
  }

  if (vaultPath !== removedPath) {
    if (selectedVaultPath === removedPath) {
      setSelectedVaultPath(null)
    }
    if (defaultWorkspacePath === removedPath) {
      setDefaultWorkspacePath(null)
    }
    return
  }

  const remainingVaults = listRemainingVaults({
    defaultVaults,
    extraVaults,
    hiddenDefaults,
    isDefault,
    removedPath,
  })
  if (remainingVaults.length === 0) {
    setSelectedVaultPath(null)
    setDefaultWorkspacePath(null)
    return
  }

  const nextPath = remainingVaults[0].path
  setSelectedVaultPath(nextPath)
  if (defaultWorkspacePath === removedPath) {
    setDefaultWorkspacePath(nextPath)
  }
  setVaultPath(nextPath)
  onSwitchRef.current()
}

export function getRemovedVaultLabel({
  path,
  defaultVaults,
  extraVaults,
}: {
  path: string
  defaultVaults: VaultOption[]
  extraVaults: VaultOption[]
}): string {
  const removedVault = [...defaultVaults, ...extraVaults].find((vault) => vault.path === path)
  return labelFromWorkspacePath(removedVault?.label ?? path)
}

export async function restoreGettingStartedVault({
  defaultPath,
  onToastRef,
  setDefaultAvailable,
  setHiddenDefaults,
  switchVault,
}: RestoreGettingStartedOptions) {
  if (!defaultPath) {
    onToastRef.current('Could not resolve the Getting Started vault path')
    return
  }

  try {
    await ensureGettingStartedVaultReady(defaultPath)
    setDefaultAvailable(true)
    setHiddenDefaults((previousHidden) => previousHidden.filter((path) => path !== defaultPath))
    switchVault(defaultPath)
    onToastRef.current('Getting Started vault ready')
  } catch (err) {
    onToastRef.current(formatGettingStartedRestoreError(err))
  }
}
