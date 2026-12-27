import { useEffect, useRef, useState } from 'react'
import { APP_STORAGE_KEYS } from '../constants/appStorage'
import { currentVaultBasePath, isPublicLinkPage } from '../lib/sharing/sharedVaultLocation'
import type { VaultEntry } from '../types'
import { notePathsMatch } from '../utils/notePathIdentity'
import { markStartupPhase } from '../lib/startupPerformance'

interface LastActiveNoteOptions {
  activeTabPath: string | null
  enabled: boolean
  entries: VaultEntry[]
  isVaultLoading: boolean
  openNote: (entry: VaultEntry) => Promise<void>
  /**
   * Wins over the stored note when it names one, e.g. the note in a shared web URL. Null when it
   * names one that isn't there and none may take its place.
   */
  preferredEntry?: (entries: VaultEntry[]) => VaultEntry | null | undefined
  /** Opens when neither of them names a note. */
  fallbackEntry?: (entries: VaultEntry[]) => VaultEntry | undefined
}

type RestoreOptions = Pick<LastActiveNoteOptions, 'activeTabPath' | 'entries' | 'openNote' | 'preferredEntry' | 'fallbackEntry'>
type CompleteRestoration = () => void

/**
 * All vaults of the web version share one storage, so someone else's has a last note of its own
 * (TOL-637). Null on a public link's page: what was read there stays out of the browser.
 */
function lastActiveNoteKey(): string | null {
  return isPublicLinkPage() ? null : `${APP_STORAGE_KEYS.lastActiveNotePath}${currentVaultBasePath()}`
}

function loadLastActiveNotePath(): string | null {
  const key = lastActiveNoteKey()
  try {
    return key && localStorage.getItem(key)
  } catch {
    return null
  }
}

function saveLastActiveNotePath(path: string | null): void {
  const key = lastActiveNoteKey()
  if (!key) return
  try {
    if (path) {
      localStorage.setItem(key, path)
    } else {
      localStorage.removeItem(key)
    }
  } catch {
    // Ignore unavailable or restricted localStorage implementations.
  }
}

function findStoredEntry(entries: VaultEntry[], storedPath: string | null): VaultEntry | undefined {
  return storedPath ? entries.find((entry) => notePathsMatch(entry.path, storedPath)) : undefined
}

function entryToRestore({ entries, fallbackEntry, preferredEntry }: RestoreOptions, storedPath: string | null): VaultEntry | undefined {
  const preferred = preferredEntry?.(entries)
  if (preferred !== undefined) return preferred ?? undefined
  return findStoredEntry(entries, storedPath) ?? fallbackEntry?.(entries)
}

function restoreLastActiveNote(options: RestoreOptions, complete: CompleteRestoration): void {
  if (options.activeTabPath) {
    complete()
    return
  }

  const storedPath = loadLastActiveNotePath()
  const storedEntry = entryToRestore(options, storedPath)
  if (!storedEntry) {
    if (storedPath) saveLastActiveNotePath(null)
    complete()
    return
  }

  markStartupPhase('last_active_note_restore_started')
  void options.openNote(storedEntry).then(() => {
    markStartupPhase('last_active_note_restored')
    complete()
  }, () => {
    saveLastActiveNotePath(null)
    complete()
  })
}

export function useLastActiveNote({
  activeTabPath,
  enabled,
  entries,
  isVaultLoading,
  openNote,
  preferredEntry,
  fallbackEntry,
}: LastActiveNoteOptions): boolean {
  const restoreAttemptedRef = useRef(!enabled)
  const [restorationComplete, setRestorationComplete] = useState(!enabled)

  useEffect(() => {
    if (!enabled || isVaultLoading || restoreAttemptedRef.current) return

    const timer = window.setTimeout(() => {
      restoreAttemptedRef.current = true
      restoreLastActiveNote(
        { activeTabPath, entries, openNote, preferredEntry, fallbackEntry },
        () => { setRestorationComplete(true); },
      )
    }, 0)

    return () => { window.clearTimeout(timer); }
  }, [activeTabPath, enabled, entries, fallbackEntry, isVaultLoading, openNote, preferredEntry])

  useEffect(() => {
    if (!enabled || !restorationComplete) return
    saveLastActiveNotePath(activeTabPath)
  }, [activeTabPath, enabled, restorationComplete])

  return restorationComplete
}
