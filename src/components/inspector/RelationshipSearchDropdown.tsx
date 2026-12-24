import { Plus } from '@phosphor-icons/react'
import type { VaultEntry } from '../../types'
import { NoteSearchList } from '../NoteSearchList'
import { translate, type AppLocale } from '../../lib/i18n'
import { useCreateOption, type NoteSearch } from './useRelationshipSearch'

type CreateAndOpenOptionProps = {
  title: string
  selected: boolean
  locale: AppLocale
  onClick: () => void
  onHover: () => void
}

function CreateAndOpenOption({ title, selected, locale, onClick, onHover }: CreateAndOpenOptionProps) {
  return (
    <button
      type="button"
      className={`flex w-full cursor-pointer items-center gap-2 border-0 bg-transparent px-3 py-1.5 text-left text-sm transition-colors ${selected ? 'bg-accent' : 'hover:bg-secondary'}`}
      data-testid="create-and-open-option"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      onMouseEnter={onHover}
    >
      <Plus size={14} className="shrink-0 text-muted-foreground" />
      <span className="truncate text-foreground">
        {translate(locale, 'inspector.relationship.createAndOpen')} <strong>{title}</strong>
      </span>
    </button>
  )
}

type SearchDropdownWithCreateProps = {
  search: NoteSearch
  onSelect: (entry: VaultEntry) => void
  query: string
  entries: VaultEntry[]
  onCreateAndOpen?: (title: string) => void
  locale: AppLocale
}

export function SearchDropdownWithCreate({
  search,
  onSelect,
  query,
  entries,
  locale,
  onCreateAndOpen,
}: SearchDropdownWithCreateProps) {
  const trimmed = query.trim()
  const { showCreate, createIndex } = useCreateOption({
    entries,
    trimmedQuery: trimmed,
    resultCount: search.results.length,
    hasCreator: !!onCreateAndOpen,
  })
  const hasResults = search.results.length > 0

  if (!hasResults && !showCreate) return null

  return (
    <div className="absolute left-0 right-0 top-full z-50 mt-0.5 rounded border border-border bg-popover shadow-md">
      {hasResults && (
        <NoteSearchList
          items={search.results}
          selectedIndex={search.selectedIndex}
          getItemKey={(item) => item.entry.path}
          onItemClick={(item) => onSelect(item.entry)}
          onItemHover={(i) => search.setSelectedIndex(i)}
          className="max-h-[160px] overflow-y-auto"
        />
      )}
      {showCreate && onCreateAndOpen && (
        <CreateAndOpenOption
          title={trimmed}
          selected={search.selectedIndex === createIndex}
          locale={locale}
          onClick={() => onCreateAndOpen(trimmed)}
          onHover={() => search.setSelectedIndex(createIndex)}
        />
      )}
    </div>
  )
}
