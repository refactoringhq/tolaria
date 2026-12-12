import { hasRemoteVault } from '../lib/remoteNotes'
import { isTauri } from '../mock-tauri'
import { isMac } from './platform'

/** The macOS app moves deleted notes to the Trash. Every other build deletes them permanently. */
export function movesDeletedNotesToTrash(): boolean {
  return isMac() && isTauri() && !hasRemoteVault()
}
