import type { VaultEntry, WorkspaceIdentity } from '../types'
import type { VaultAiAccess, VaultOption } from '../components/status-bar/types'
import { ACCENT_COLOR_PICKER_KEYS } from './typeColors'
import {
  isNonBlankWorkspacePath,
  uniqueNonBlankWorkspacePaths,
  workspaceStringValue,
} from './workspacePaths'

export const WORKSPACE_COLORS = ACCENT_COLOR_PICKER_KEYS
export type WorkspaceColor = typeof WORKSPACE_COLORS[number]

interface WorkspaceIdentityOptions {
  defaultWorkspacePath?: string | null
}

interface WorkspaceLabelInput {
  label: string
}

interface WorkspaceGraphOptions<T> {
  defaultVaultPath: string
  enabled: boolean
  vaults: T[]
}

interface WorkspaceSetOptions<T> {
  defaultVaultPath: string
  vaults: T[]
}

interface WritableWorkspaceOptions<T> {
  defaultVaultPath: string
  graphVaults: T[] | undefined
}

export function normalizeWorkspaceSlug(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return normalized || null
}

function slugifyWorkspaceAlias({ label }: WorkspaceLabelInput): string {
  return normalizeWorkspaceSlug(label) || 'workspace'
}

export function labelFromWorkspacePath(path: string | null | undefined): string {
  return workspaceStringValue(path).split(/[\\/]/).filter(Boolean).pop() || 'Workspace'
}

function shortLabelFromLabel({ label }: WorkspaceLabelInput): string {
  const words = label.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'W'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return words.slice(0, 2).map((word) => word[0].toUpperCase()).join('')
}

function workspaceShortLabelFromVault(vault: Pick<VaultOption, 'shortLabel'>, label: string): string {
  const customShortLabel = workspaceStringValue(vault.shortLabel).trim().toUpperCase().slice(0, 3)
  return customShortLabel || shortLabelFromLabel({ label })
}

export function workspaceAliasFromOption(vault: Pick<VaultOption, 'alias' | 'label' | 'path'>): string {
  const alias = workspaceStringValue(vault.alias).trim()
  return slugifyWorkspaceAlias({
    label: alias || labelFromWorkspacePath(vault.path),
  })
}

export function workspaceLabelFromVault(vault: Pick<VaultOption, 'label' | 'path'>): string {
  const label = workspaceStringValue(vault.label).trim()
  if (!label) return labelFromWorkspacePath(vault.path)

  const isAbsolutePath = /^[\\/]/.test(label) || /^[a-z]:[\\/]/i.test(label)
  return isAbsolutePath ? labelFromWorkspacePath(label) : label
}

export function workspaceIdentityFromVault(
  vault: VaultOption,
  options: WorkspaceIdentityOptions = {},
): WorkspaceIdentity {
  const path = workspaceStringValue(vault.path)
  const label = workspaceLabelFromVault(vault)
  const alias = workspaceAliasFromOption({ ...vault, label })
  return {
    id: alias,
    label,
    alias,
    path,
    shortLabel: workspaceShortLabelFromVault(vault, label),
    color: vault.color ?? null,
    icon: vault.icon ?? null,
    mounted: vault.mounted !== false,
    available: vault.available !== false,
    defaultForNewNotes: options.defaultWorkspacePath === path,
  }
}

export function workspaceForEntry(entry: Pick<VaultEntry, 'workspace' | 'path'>): WorkspaceIdentity | null {
  return entry.workspace ?? null
}

export function workspacePathForEntry(entry: Pick<VaultEntry, 'workspace'>): string | undefined {
  return entry.workspace?.path
}

export function vaultPathForEntry(entry: Pick<VaultEntry, 'workspace'>, fallbackVaultPath: string): string {
  return workspacePathForEntry(entry) ?? fallbackVaultPath
}

export function workspaceLabelForEntry(entry: Pick<VaultEntry, 'workspace'>): string | null {
  return entry.workspace?.label ?? null
}

export function mountedWorkspacePaths(vaults: VaultOption[]): string[] {
  return vaults
    .filter((vault) => vault.available !== false && vault.mounted !== false)
    .map((vault) => vault.path)
    .filter(isNonBlankWorkspacePath)
}

export function workspacesMountedInGraph<T extends { path: string; available?: boolean; mounted?: boolean; managedDefault?: boolean }>({
  defaultVaultPath,
  vaults,
}: WorkspaceSetOptions<T>): T[] {
  const defaultPath = workspaceStringValue(defaultVaultPath)
  return vaults.filter((vault) => {
    const path = workspaceStringValue(vault.path)
    if (!path.trim()) return false
    if (path === defaultPath) return true
    return vault.available !== false && vault.mounted !== false
  })
}

export function graphWorkspaceVaults<T extends { path: string; available?: boolean; mounted?: boolean; managedDefault?: boolean }>({
  defaultVaultPath,
  enabled,
  vaults,
}: WorkspaceGraphOptions<T>): T[] | undefined {
  if (!enabled) return undefined
  return workspacesMountedInGraph({ defaultVaultPath, vaults })
}

function shouldLoadGraphWorkspace(vault: { path: string; available?: boolean; managedDefault?: boolean }): boolean {
  if (!workspaceStringValue(vault.path).trim()) return false
  if (vault.available === false) return false
  return true
}

export function graphWorkspaceVaultsForLoading<T extends { path: string; available?: boolean; mounted?: boolean; managedDefault?: boolean }>({
  defaultVaultPath,
  enabled,
  vaults,
}: WorkspaceGraphOptions<T>): Array<T & { mounted: true }> | undefined {
  if (!enabled) return undefined
  const byPath = new Map<string, T & { mounted: true }>()
  for (const vault of vaults) {
    if (shouldLoadGraphWorkspace(vault)) {
      const path = workspaceStringValue(vault.path)
      byPath.set(path, { ...vault, path, mounted: true } as T & { mounted: true })
    }
  }
  const fallbackPath = workspaceStringValue(defaultVaultPath)
  if (fallbackPath.trim() && !byPath.has(fallbackPath)) {
    byPath.set(fallbackPath, { path: fallbackPath, mounted: true } as T & { mounted: true })
  }
  return [...byPath.values()]
}

export function visibleWorkspacePaths({
  defaultVaultPath,
  enabled,
  vaults,
}: WorkspaceGraphOptions<VaultOption>): string[] | undefined {
  if (!enabled) return undefined
  return uniqueNonBlankWorkspacePaths([defaultVaultPath, ...mountedWorkspacePaths(vaults)])
}

export function filterEntriesToVisibleWorkspaces(
  entries: VaultEntry[],
  visiblePaths: readonly string[] | undefined,
): VaultEntry[] {
  if (!visiblePaths) return entries
  const visiblePathSet = new Set(visiblePaths)
  return entries.filter((entry) => {
    const workspacePath = workspacePathForEntry(entry)
    return !workspacePath || visiblePathSet.has(workspacePath)
  })
}

function isWritableWorkspace(workspace: { available?: boolean; mounted?: boolean }): boolean {
  return workspace.available !== false && workspace.mounted !== false
}

export function writableWorkspacePaths<T extends { path: string; available?: boolean; mounted?: boolean }>({
  defaultVaultPath,
  graphVaults,
}: WritableWorkspaceOptions<T>): string[] {
  const workspaces: Array<{ path: string; available?: boolean; mounted?: boolean }> = graphVaults ?? [{ path: defaultVaultPath }]
  return workspaces
    .filter(isWritableWorkspace)
    .map((workspace) => workspace.path)
    .filter(isNonBlankWorkspacePath)
}

export interface AiVaultScope {
  /** Shared vaults AI started anywhere may use, in the order of the writable vault list. */
  aiVaultPaths: string[]
  /** Vaults whose AI access is off (ADR 0329). */
  aiAccessOffVaultPaths: string[]
  /** Vaults whose AI access is isolated (ADR 0330). */
  aiIsolatedVaultPaths: string[]
  /** For each isolated vault, the only vault list a run started there may use. */
  aiIsolatedRunVaultPaths: ReadonlyMap<string, string[]>
}

function vaultPathsWithAiAccess(
  vaults: ReadonlyArray<Pick<VaultOption, 'path' | 'aiAccess'>>,
  aiAccess: VaultAiAccess,
): string[] {
  return vaults.filter((vault) => vault.aiAccess === aiAccess).map((vault) => vault.path)
}

export function aiVaultScope(
  writablePaths: readonly string[],
  vaults: ReadonlyArray<Pick<VaultOption, 'path' | 'aiAccess'>>,
): AiVaultScope {
  const aiAccessOffVaultPaths = vaultPathsWithAiAccess(vaults, 'off')
  const aiIsolatedVaultPaths = vaultPathsWithAiAccess(vaults, 'isolated')
  const unsharedPaths = new Set([...aiAccessOffVaultPaths, ...aiIsolatedVaultPaths])
  return {
    aiVaultPaths: writablePaths.filter((path) => !unsharedPaths.has(path)),
    aiAccessOffVaultPaths,
    aiIsolatedVaultPaths,
    aiIsolatedRunVaultPaths: new Map(aiIsolatedVaultPaths.map((path) => [path, [path]])),
  }
}

/** The vaults an AI run started in `vaultPath` may use: only that vault when it is isolated. */
export function aiVaultPathsForRun(
  scope: Pick<AiVaultScope, 'aiVaultPaths' | 'aiIsolatedRunVaultPaths'>,
  vaultPath: string,
): string[] {
  return scope.aiIsolatedRunVaultPaths.get(vaultPath) ?? scope.aiVaultPaths
}

export function workspaceDisplayPrefix(entry: Pick<VaultEntry, 'workspace'>): string | null {
  const workspace = entry.workspace ?? null
  return workspace ? `${workspace.label} / ` : null
}
