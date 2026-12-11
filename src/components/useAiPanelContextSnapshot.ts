import { useMemo } from 'react'
import type { VaultEntry } from '../types'
import {
  buildContextSnapshot,
  collectLinkedEntries,
  type NoteListItem,
} from '../utils/ai-context'
import { isPathInsideVaultRoot } from '../utils/vaultPathContainment'
import { extractInlineWikilinkReferences } from './inlineWikilinkText'

interface UseAiPanelContextSnapshotArgs {
  activeEntry?: VaultEntry | null
  activeNoteContent?: string | null
  entries?: VaultEntry[]
  input: string
  openTabs?: VaultEntry[]
  noteList?: NoteListItem[]
  noteListFilter?: { type: string | null; query: string }
  /** The vaults the AI run may use. Context from other vaults is left out (ADR 0330). */
  vaultPaths?: readonly string[]
}

/** Keeps only the items that live in one of the run's vaults. */
export function scopeAiContextToVaults<T extends { path: string }>(
  items: T[] | undefined,
  vaultPaths: readonly string[] | undefined,
): T[] | undefined {
  if (!items || !vaultPaths?.length) return items
  return items.filter((item) => vaultPaths.some((vaultPath) => isPathInsideVaultRoot(item.path, vaultPath)))
}

function useScopedContextSources({
  entries,
  openTabs,
  noteList,
  vaultPaths,
}: Pick<UseAiPanelContextSnapshotArgs, 'entries' | 'openTabs' | 'noteList' | 'vaultPaths'>) {
  return useMemo(() => ({
    entries: scopeAiContextToVaults(entries, vaultPaths),
    openTabs: scopeAiContextToVaults(openTabs, vaultPaths),
    noteList: scopeAiContextToVaults(noteList, vaultPaths),
  }), [entries, noteList, openTabs, vaultPaths])
}

export function useAiPanelContextSnapshot({
  activeEntry,
  activeNoteContent,
  input,
  noteListFilter,
  ...sources
}: UseAiPanelContextSnapshotArgs) {
  const { entries, openTabs, noteList } = useScopedContextSources(sources)
  const linkedEntries = useMemo(() => {
    if (!activeEntry || !entries) return []
    return collectLinkedEntries(activeEntry, entries)
  }, [activeEntry, entries])

  const draftReferences = useMemo(
    () => extractInlineWikilinkReferences(input, entries ?? []),
    [entries, input],
  )

  const contextPrompt = useMemo(() => {
    if (!activeEntry || !entries) return undefined
    return buildContextSnapshot({
      activeEntry,
      activeNoteContent: activeNoteContent ?? undefined,
      openTabs,
      noteList,
      noteListFilter,
      entries,
      references: draftReferences.length > 0 ? draftReferences : undefined,
    })
  }, [activeEntry, activeNoteContent, draftReferences, entries, noteList, noteListFilter, openTabs])

  return { linkedEntries, contextPrompt }
}
