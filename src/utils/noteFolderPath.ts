import { relativePathForVaultItem } from './deepLinks'

interface NoteFolderPathInput {
  notePath: string
  vaultPath?: string | null
}

/** The folders from the vault root to the note: `[]` in the vault root, `null` when the note is outside a known vault. */
export function noteFolderSegments({ notePath, vaultPath }: NoteFolderPathInput): string[] | null {
  if (!vaultPath) return null
  const relativePath = relativePathForVaultItem({ itemPath: notePath, vaultPath })
  return relativePath === null ? null : relativePath.split('/').slice(0, -1)
}
