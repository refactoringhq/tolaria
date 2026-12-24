import { useCallback } from 'react'
import type { VaultEntry } from '../../types'
import { useNoteSearch } from '../../hooks/useNoteSearch'
import {
  confirmRelationshipSelection,
  hasExactTitleMatch,
  shouldShowSearchDropdown,
  type NoteCreator,
} from './relationshipRefs'

export type NoteSearch = ReturnType<typeof useNoteSearch>

interface CreateOptionArgs {
  entries: VaultEntry[]
  trimmedQuery: string
  resultCount: number
  hasCreator: boolean
}

type SelectionStep = (index: number, totalItems: number) => number

const SEARCH_KEY_STEPS = new Map<string, SelectionStep>([
  ['ArrowDown', (index, totalItems) => Math.min(index + 1, totalItems - 1)],
  ['ArrowUp', (index) => Math.max(index - 1, 0)],
])

/** Shared keyboard navigation for search dropdowns with an optional "create" item. */
function useSearchKeyboard(
  search: NoteSearch,
  totalItems: number,
  onConfirm: () => void,
  onEscape: () => void,
) {
  return useCallback(
    (e: React.KeyboardEvent) => {
      const step = SEARCH_KEY_STEPS.get(e.key)
      if (step !== undefined) {
        e.preventDefault()
        search.setSelectedIndex((i: number) => step(i, totalItems))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        onConfirm()
      } else if (e.key === 'Escape') {
        onEscape()
      }
    },
    [search, totalItems, onConfirm, onEscape],
  )
}

/** Wraps the create-and-open-note pattern: calls the async creator, then defers a side-effect to the next tick. */
export function useCreateAndOpen(
  onCreateAndOpenNote: NoteCreator | undefined,
  afterCreate: (title: string) => void,
  onDone: () => void,
) {
  return useCallback(
    async (title: string) => {
      if (!onCreateAndOpenNote || !title) return
      const ok = await onCreateAndOpenNote(title)
      if (!ok) return
      // Defer frontmatter update to next tick to avoid radix-ui
      // infinite setState loop from overlapping render batches
      setTimeout(() => afterCreate(title), 0)
      onDone()
    },
    [onCreateAndOpenNote, afterCreate, onDone],
  )
}

/** Derives create-option state from search results and entries. */
export function useCreateOption({ entries, trimmedQuery, resultCount, hasCreator }: CreateOptionArgs) {
  const showCreate = hasCreator && trimmedQuery.length > 0 && !hasExactTitleMatch({ entries, title: trimmedQuery })
  return {
    showCreate,
    createIndex: resultCount,
    totalItems: resultCount + (showCreate ? 1 : 0),
  }
}

export type RelationshipSearchOptions = {
  entries: VaultEntry[]
  query: string
  focused: boolean
  hasCreator: boolean
  onCreate?: (title: string) => void
  onSelectEntry: (entry: VaultEntry) => void
  onFallback?: () => void
  onEscape: () => void
}

/** Search state, keyboard handling and dropdown visibility shared by relationship note inputs. */
export function useRelationshipSearch(options: RelationshipSearchOptions) {
  const { entries, query, focused, hasCreator, onCreate, onSelectEntry, onFallback, onEscape } = options
  const search = useNoteSearch(entries, query, 8)
  const trimmed = query.trim()
  const resultCount = search.results.length
  const { showCreate, createIndex, totalItems } = useCreateOption({
    entries,
    trimmedQuery: trimmed,
    resultCount,
    hasCreator,
  })
  const { selectedIndex, selectedEntry } = search

  const handleConfirm = useCallback(() => {
    confirmRelationshipSelection({
      showCreate,
      selectedIndex,
      createIndex,
      trimmed,
      selectedEntry: selectedEntry ?? undefined,
      onCreate,
      onSelectEntry,
      onFallback,
    })
  }, [showCreate, selectedIndex, selectedEntry, createIndex, trimmed, onCreate, onSelectEntry, onFallback])

  const handleKeyDown = useSearchKeyboard(search, totalItems, handleConfirm, onEscape)
  const showDropdown = shouldShowSearchDropdown({ focused, trimmed, resultCount, showCreate })

  return { search, handleKeyDown, showDropdown }
}
