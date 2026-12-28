import { useCallback, type Dispatch, type SetStateAction } from 'react'
import type { VaultEntry, GitCommit, GitPushResult } from '../types'
import { normalizeVaultEntry } from '../utils/vaultMetadataNormalization'
import { commitWithPush, tauriCall } from './vaultLoaderCommands'

export function useEntryMutations(
  setEntries: Dispatch<SetStateAction<VaultEntry[]>>,
  trackNew: (path: string) => void,
) {
  const addEntry = useCallback((entry: VaultEntry) => {
    const normalizedEntry = normalizeVaultEntry(entry)
    setEntries((prev) => {
      if (prev.some(e => e.path === normalizedEntry.path)) return prev
      return [normalizedEntry, ...prev]
    })
    trackNew(normalizedEntry.path)
  }, [setEntries, trackNew])

  /** Entries that were gone for a moment; unlike added ones they aren't new. */
  const putBackEntries = useCallback((entries: VaultEntry[]) => {
    setEntries((prev) => entriesPutBack(prev, entries))
  }, [setEntries])

  const updateEntry = useCallback((path: string, patch: Partial<VaultEntry>) => {
    setEntries((prev) => {
      let changed = false
      const next = prev.map((entry, index) => {
        if (entry.path === path) {
          changed = true
          return normalizeVaultEntry({ ...entry, ...patch }, '', index)
        }
        return entry
      })
      return changed ? next : prev
    })
  }, [setEntries])

  const removeEntry = useCallback((path: string) => {
    setEntries((prev) => removeEntryByPath(prev, path))
  }, [setEntries])

  const removeEntries = useCallback((paths: string[]) => {
    if (paths.length === 0) return
    setEntries((prev) => removeEntriesByPath(prev, paths))
  }, [setEntries])

  const replaceEntry = useCallback((oldPath: string, patch: Partial<VaultEntry> & { path: string }) => {
    setEntries((prev) => replaceEntryByPath(prev, oldPath, patch))
  }, [setEntries])

  return { addEntry, putBackEntries, updateEntry, removeEntry, removeEntries, replaceEntry }
}

function entriesPutBack(entries: VaultEntry[], returned: VaultEntry[]): VaultEntry[] {
  const known = new Set(entries.map(({ path }) => path))
  const missing = returned.filter(({ path }) => !known.has(path))
  return missing.length === 0 ? entries : [...missing.map((entry) => normalizeVaultEntry(entry)), ...entries]
}

function removeEntryByPath(entries: VaultEntry[], path: string): VaultEntry[] {
  const nextEntries = entries.filter((entry) => entry.path !== path)
  if (nextEntries.length === entries.length) return entries
  return nextEntries
}

function removeEntriesByPath(entries: VaultEntry[], paths: string[]): VaultEntry[] {
  if (paths.length === 0) return entries

  const pathSet = new Set(paths)
  const nextEntries = entries.filter((entry) => !pathSet.has(entry.path))
  if (nextEntries.length === entries.length) return entries
  return nextEntries
}

function replaceEntryByPath(
  entries: VaultEntry[],
  oldPath: string,
  patch: Partial<VaultEntry> & { path: string },
): VaultEntry[] {
  const entryIndex = entries.findIndex((entry) => entry.path === oldPath)
  if (entryIndex < 0) return entries

  return entries.map((entry, index) => (
    index === entryIndex ? normalizeVaultEntry({ ...entry, ...patch }, '', entryIndex) : entry
  ))
}

export function useGitLoaders(vaultPath: string) {
  const loadGitHistory = useCallback(async (path: string): Promise<GitCommit[]> => {
    try {
      return await tauriCall<GitCommit[]>({
        command: 'get_file_history',
        tauriArgs: { vaultPath, path },
        mockArgs: { path },
      })
    }
    catch (err) { console.warn('Failed to load git history:', err); return [] }
  }, [vaultPath])

  const loadDiffAtCommit = useCallback((path: string, commitHash: string): Promise<string> =>
    tauriCall<string>({
      command: 'get_file_diff_at_commit',
      tauriArgs: { vaultPath, path, commitHash },
      mockArgs: { path, commitHash },
    }), [vaultPath])

  const loadDiff = useCallback((path: string): Promise<string> =>
    tauriCall<string>({
      command: 'get_file_diff',
      tauriArgs: { vaultPath, path },
      mockArgs: { path },
    }), [vaultPath])

  const commitAndPush = useCallback((message: string): Promise<GitPushResult> =>
    commitWithPush({ vaultPath, message }), [vaultPath])

  return { loadGitHistory, loadDiffAtCommit, loadDiff, commitAndPush }
}
