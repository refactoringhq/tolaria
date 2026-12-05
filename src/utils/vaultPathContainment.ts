import { type NotePath, normalizeNotePathForIdentity, type VaultPath, type VaultRelativePath } from './notePathIdentity'

function tildeRootSuffix(path: VaultPath): VaultRelativePath | null {
  if (path === '~') return ''
  return path.startsWith('~/') ? path.slice(1) : null
}

function expandTildeRootFromTarget(targetPath: NotePath, rootPath: VaultPath): VaultPath {
  const suffix = tildeRootSuffix(rootPath)
  if (suffix === null || suffix === '') return rootPath
  const suffixIndex = targetPath.indexOf(suffix)
  return suffixIndex > 0 ? `${targetPath.slice(0, suffixIndex)}${suffix}` : rootPath
}

export function vaultPathComparisonKey(path: NotePath): NotePath {
  const normalizedPath = normalizeNotePathForIdentity(path)
  return /^[a-z]:/i.test(normalizedPath) ? normalizedPath.toLowerCase() : normalizedPath
}

function vaultContainmentPaths(path: NotePath, vaultPath: VaultPath): { target: NotePath; root: VaultPath } {
  const target = normalizeNotePathForIdentity(path)
  return { target, root: expandTildeRootFromTarget(target, normalizeNotePathForIdentity(vaultPath)) }
}

function relativePathInsideRoot(path: NotePath, vaultPath: VaultPath): VaultRelativePath | null {
  const { target, root } = vaultContainmentPaths(path, vaultPath)
  if (!root || !target) return null
  const [targetKey, rootKey] = [vaultPathComparisonKey(target), vaultPathComparisonKey(root)]
  if (targetKey === rootKey) return ''
  return targetKey.startsWith(`${rootKey}/`) ? target.slice(root.length + 1) : null
}

// A blank root is the whole-vault scope, not a missing one: remote vaults use it (persistenceScopeFor, TOL-422).
export function isPathInsideVaultRoot(path: NotePath, vaultPath: VaultPath): boolean {
  const trimmedVaultPath = vaultPath.trim()
  return !trimmedVaultPath || relativePathInsideRoot(path, trimmedVaultPath) !== null
}

export function vaultRelativePathInsideRoot(path: NotePath, vaultPath: VaultPath): VaultRelativePath | null {
  const trimmedVaultPath = vaultPath.trim()
  return trimmedVaultPath ? relativePathInsideRoot(path, trimmedVaultPath) : null
}

export function canWritePathToVault(path: NotePath, vaultPath: VaultPath | readonly VaultPath[]): boolean {
  if (typeof vaultPath !== 'string') {
    return vaultPath.some((candidate) => canWritePathToVault(path, candidate))
  }
  return isPathInsideVaultRoot(path, vaultPath)
}
