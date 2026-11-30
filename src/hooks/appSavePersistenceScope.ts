import { hasRemoteVault } from '../lib/vaultBackend'

/**
 * Where saves may go. On a Tolaria remote note paths are vault-relative, so the whole vault
 * is the scope: a note edited outside its live document (offline, TOL-422) is saved.
 */
export function persistenceScopeFor(writableVaultPaths: readonly string[] | undefined, resolvedPath: string): string | readonly string[] {
  if (hasRemoteVault()) return ''
  return writableVaultPaths && writableVaultPaths.length > 0 ? writableVaultPaths : resolvedPath
}
