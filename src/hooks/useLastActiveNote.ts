import { useEffect, useRef, useState, type RefObject } from 'react'
import { APP_STORAGE_KEYS } from '../constants/appStorage'
import { currentVaultBasePath, isPublicLinkPage } from '../lib/sharing/sharedVaultLocation'
import type { VaultEntry } from '../types'
import { notePathsMatch } from '../utils/notePathIdentity'
import { markStartupPhase } from '../lib/startupPerformance'
import { useLatestRef } from './useLatestRef'

type PreferredEntry = VaultEntry | null | undefined

interface LastActiveNoteOptions {
  activeTabPath: string | null
  enabled: boolean
  entries: VaultEntry[]
  isVaultLoading: boolean
  openNote: (entry: VaultEntry) => Promise<void>
  /**
   * Wins over the stored note when it names one, e.g. the note in a shared web URL. Null when it
   * names one that isn't there and none may take its place. It may have to ask for it first.
   */
  preferredEntry?: (entries: VaultEntry[]) => PreferredEntry | Promise<PreferredEntry>
  /** Opens when neither of them names a note. */
  fallbackEntry?: (entries: VaultEntry[]) => VaultEntry | undefined
}

type RestoreOptions = Pick<LastActiveNoteOptions, 'entries' | 'preferredEntry' | 'fallbackEntry'>
/** As they are by now: finding the note can take a while. */
type OpenNotes = RefObject<Pick<LastActiveNoteOptions, 'activeTabPath' | 'openNote'>>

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

async function entryToRestore({ entries, fallbackEntry, preferredEntry }: RestoreOptions, storedPath: string | null): Promise<VaultEntry | undefined> {
  const preferred = await preferredEntry?.(entries)
  if (preferred !== undefined) return preferred ?? undefined
  return findStoredEntry(entries, storedPath) ?? fallbackEntry?.(entries)
}

async function restoreLastActiveNote(options: RestoreOptions, notes: OpenNotes): Promise<void> {
  if (notes.current.activeTabPath) return

  const storedPath = loadLastActiveNotePath()
  const entry = await entryToRestore(options, storedPath)
  if (notes.current.activeTabPath) return
  if (!entry) {
    if (storedPath) saveLastActiveNotePath(null)
    return
  }

  markStartupPhase('last_active_note_restore_started')
  try {
    await notes.current.openNote(entry)
    markStartupPhase('last_active_note_restored')
  } catch {
    saveLastActiveNotePath(null)
  }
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
  const notes = useLatestRef({ activeTabPath, openNote })

  useEffect(() => {
    if (!enabled || isVaultLoading || restoreAttemptedRef.current) return

    const timer = window.setTimeout(() => {
      restoreAttemptedRef.current = true
      void restoreLastActiveNote({ entries, preferredEntry, fallbackEntry }, notes)
        .finally(() => { setRestorationComplete(true) })
    }, 0)

    return () => { window.clearTimeout(timer); }
  }, [enabled, entries, fallbackEntry, isVaultLoading, notes, preferredEntry])

  useEffect(() => {
    if (!enabled || !restorationComplete) return
    saveLastActiveNotePath(activeTabPath)
  }, [activeTabPath, enabled, restorationComplete])

  return restorationComplete
}
