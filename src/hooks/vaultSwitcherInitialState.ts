import type { Dispatch, MutableRefObject, SetStateAction } from 'react'
import type { VaultOption } from '../components/status-bar/types'
import { loadVaultList } from '../utils/vaultListStore'
import { sanitizeDefaultWorkspacePath } from './vaultSwitcherSanitization'
import { serializePersistedVaultSnapshot } from './useVaultRegistryRefresh'
import {
  GETTING_STARTED_LABEL,
  checkVaultAvailability,
  isCanonicalGettingStartedPath,
  resolveDefaultPath,
  syncDefaultVaultExport,
} from './vaultSwitcherDefaults'

function isUnavailableGettingStartedVault(vault: VaultOption): boolean {
  return vault.label === GETTING_STARTED_LABEL && vault.available === false
}

function shouldDropPersistedGettingStartedVault(vault: VaultOption, resolvedDefaultPath: string): boolean {
  return isCanonicalGettingStartedPath(vault.path, resolvedDefaultPath) && isUnavailableGettingStartedVault(vault)
}

export async function loadInitialVaultState() {
  const [vaultListResult, defaultPathResult] = await Promise.allSettled([loadVaultList(), resolveDefaultPath()])
  const { vaults, activeVault, defaultWorkspacePath, hasPersistedDefaultWorkspace, hiddenDefaults } =
    vaultListResult.status === 'fulfilled'
    ? vaultListResult.value
      : {
          vaults: [],
          activeVault: null,
          defaultWorkspacePath: null,
          hasPersistedDefaultWorkspace: false,
          hiddenDefaults: [],
        }
  const resolvedDefaultPath = defaultPathResult.status === 'fulfilled' ? defaultPathResult.value : ''
  const defaultAvailable = await checkVaultAvailability(resolvedDefaultPath)

  if (vaultListResult.status === 'rejected') {
    console.warn('Failed to load vault list:', vaultListResult.reason)
  }

  const sanitizedState = sanitizeCanonicalGettingStartedState({
    activeVault,
    defaultAvailable,
    hiddenDefaults,
    resolvedDefaultPath,
    vaults,
  })
  const persistedSnapshot = serializePersistedVaultSnapshot(vaults, activeVault, hiddenDefaults, defaultWorkspacePath)
  const sanitizedDefaultWorkspacePath = sanitizeDefaultWorkspacePath({
    activeVault: sanitizedState.activeVault,
    defaultAvailable,
    defaultWorkspacePath,
    resolvedDefaultPath,
    vaults: sanitizedState.vaults,
  })

  return {
    ...sanitizedState,
    defaultWorkspacePath: sanitizedDefaultWorkspacePath,
    hasPersistedDefaultWorkspace,
    persistedSnapshot,
  }
}

function sanitizeCanonicalGettingStartedState({
  activeVault,
  defaultAvailable,
  hiddenDefaults,
  resolvedDefaultPath,
  vaults,
}: {
  activeVault: string | null
  defaultAvailable: boolean
  hiddenDefaults: string[]
  resolvedDefaultPath: string
  vaults: VaultOption[]
}) {
  if (!resolvedDefaultPath) {
    return {
      activeVault,
      defaultAvailable,
      hiddenDefaults,
      resolvedDefaultPath,
      vaults,
    }
  }

  const filteredVaults = vaults.filter((vault) => !shouldDropPersistedGettingStartedVault(vault, resolvedDefaultPath))
  const removedStarterPaths = new Set(
    vaults
      .filter((vault) => shouldDropPersistedGettingStartedVault(vault, resolvedDefaultPath))
      .map((vault) => vault.path),
  )
  const sanitizedActiveVault = resolveSanitizedGettingStartedSelection({
    activeVault,
    defaultAvailable,
    filteredVaults,
    removedStarterPaths,
    resolvedDefaultPath,
  })

  return {
    activeVault: sanitizedActiveVault,
    defaultAvailable,
    hiddenDefaults,
    resolvedDefaultPath,
    vaults: filteredVaults,
  }
}

function resolveSanitizedGettingStartedSelection({
  activeVault,
  defaultAvailable,
  filteredVaults,
  removedStarterPaths,
  resolvedDefaultPath,
}: {
  activeVault: string | null
  defaultAvailable: boolean
  filteredVaults: VaultOption[]
  removedStarterPaths: Set<string>
  resolvedDefaultPath: string
}): string | null {
  if (!activeVault || !removedStarterPaths.has(activeVault)) {
    return activeVault
  }

  if (isCanonicalGettingStartedPath(activeVault, resolvedDefaultPath) && defaultAvailable) {
    return activeVault
  }

  return filteredVaults[0]?.path ?? null
}

export function buildDefaultVaults({
  defaultAvailable,
  defaultPath,
}: {
  defaultAvailable: boolean
  defaultPath: string
}): VaultOption[] {
  if (!defaultAvailable || !defaultPath) {
    return []
  }

  return [{ label: GETTING_STARTED_LABEL, path: defaultPath, managedDefault: true }]
}

export function buildVisibleDefaultVaults({
  defaultVaults,
  hiddenDefaults,
}: {
  defaultVaults: VaultOption[]
  hiddenDefaults: string[]
}): VaultOption[] {
  return defaultVaults.filter((vault) => !hiddenDefaults.includes(vault.path))
}

export function applyResolvedDefaultPath({
  defaultAvailable,
  resolvedDefaultPath,
  setDefaultAvailable,
  setDefaultPath,
}: {
  defaultAvailable: boolean
  resolvedDefaultPath: string
  setDefaultAvailable: Dispatch<SetStateAction<boolean>>
  setDefaultPath: Dispatch<SetStateAction<string>>
}) {
  setDefaultAvailable(defaultAvailable)

  if (!resolvedDefaultPath) {
    return
  }

  setDefaultPath(resolvedDefaultPath)
  syncDefaultVaultExport(resolvedDefaultPath)
}

export const normalizeInitialSelectedVaultPath = (
  activeVault: string | null,
  resolvedDefaultPath: string,
  vaults: VaultOption[],
  hasPersistedDefaultWorkspace: boolean,
): string | null => {
  if (!activeVault) {
    return null
  }

  const isRememberedDefaultOnlySelection = activeVault === resolvedDefaultPath
    && vaults.length === 0
    && !hasPersistedDefaultWorkspace
  return isRememberedDefaultOnlySelection ? null : activeVault
}

export function applyInitialVaultTarget({
  activeVault,
  resolvedDefaultPath,
  setSelectedVaultPath,
  setVaultPath,
  onSwitchRef,
}: {
  activeVault: string | null
  resolvedDefaultPath: string
  setSelectedVaultPath: Dispatch<SetStateAction<string | null>>
  setVaultPath: Dispatch<SetStateAction<string>>
  onSwitchRef: MutableRefObject<() => void>
}) {
  if (activeVault) {
    setVaultPath(activeVault)
    setSelectedVaultPath(activeVault)
    onSwitchRef.current()
    return
  }

  if (resolvedDefaultPath) {
    setVaultPath(resolvedDefaultPath)
  }
}
