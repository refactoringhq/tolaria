import { useMemo } from 'react'
import { createRemoteVaultBackend } from '../../packages/collab-client/src/remoteVaultBackend'
import { resolvePlatformCapabilities } from '../lib/platformCapabilities'
import { hasRemoteVault, remoteVaultOptions } from '../lib/vaultBackend'
import { isTauri } from '../mock-tauri'
import { isWebBuild } from '../utils/webBuild'

function resolveShellPlatformCapabilities() {
  if (isTauri()) return resolvePlatformCapabilities('tauri')
  return resolvePlatformCapabilities(hasRemoteVault() ? 'remote' : 'mock')
}

export function useAppShellPlatform() {
  const platformCapabilities = useMemo(() => resolveShellPlatformCapabilities(), [])
  const { perNoteEditors } = platformCapabilities
  const vaultBackend = useMemo(() => {
    // The live editor asks in the person's name, too (TOL-639).
    const remote = perNoteEditors ? remoteVaultOptions() : null
    return remote && createRemoteVaultBackend(remote)
  }, [perNoteEditors])
  const webShell = isWebBuild() || perNoteEditors
  return { platformCapabilities, vaultBackend, webShell }
}
