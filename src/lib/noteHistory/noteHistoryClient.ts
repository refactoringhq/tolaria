import type { RemoteNoteHistory } from '../../../packages/collab-client/src/remoteHistory'
import { createRemoteHistory } from '../../../packages/collab-client/src/remoteVaultBackend'
import { followingRefusals } from '../sharing/refusedNotes'
import { createVaultBackend, hasRemoteVault, remoteVaultOptions } from '../vaultBackend'

export type { RemoteNoteHistory }

/** Note history lives on the Tolaria remote: null on the desktop and the mock browser build. */
export function noteHistoryClient(): RemoteNoteHistory | null {
  const remote = remoteVaultOptions()
  if (!remote) return null
  const history = createRemoteHistory(remote)
  return {
    ...history,
    list: followingRefusals(history.list),
    read: followingRefusals(history.read),
    restore: followingRefusals(history.restore),
  }
}

/** The note as the server has it now, what a checkpoint is compared with. */
export async function currentNoteContent(path: string): Promise<string> {
  return (await createVaultBackend('').files.read(path)).content
}

/** Shown in the note's menu only where there is a history to show. */
export function hasNoteHistory(): boolean {
  return hasRemoteVault()
}
