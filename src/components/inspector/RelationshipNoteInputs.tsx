import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEventHandler, type RefObject } from 'react'
import { X } from '@phosphor-icons/react'
import type { VaultEntry } from '../../types'
import { translate, type AppLocale } from '../../lib/i18n'
import { canonicalRefForEntry, canonicalRefForTitle, type NoteCreator } from './relationshipRefs'
import { SearchDropdownWithCreate } from './RelationshipSearchDropdown'
import { useCreateAndOpen, useRelationshipSearch } from './useRelationshipSearch'

export type InlineAddNoteProps = {
  entries: VaultEntry[]
  sourceEntry?: VaultEntry
  vaultPath: string
  onAdd: (ref: string) => void
  onAddAfterCreate?: (ref: string) => void
  onCreateAndOpenNote?: NoteCreator
  locale: AppLocale
}

function useInlineAddNoteActions(props: InlineAddNoteProps, query: string, dismiss: () => void) {
  const { entries, sourceEntry, vaultPath, onAdd, onAddAfterCreate, onCreateAndOpenNote } = props
  const lookupContext = useMemo(() => ({ entries, sourceEntry, vaultPath }), [entries, sourceEntry, vaultPath])
  const trimmed = query.trim()

  const selectAndClose = useCallback(
    (ref: string) => {
      onAdd(ref)
      dismiss()
    },
    [onAdd, dismiss],
  )

  const selectEntryAndClose = useCallback(
    (entry: VaultEntry) => selectAndClose(canonicalRefForEntry({ entry, ...lookupContext })),
    [selectAndClose, lookupContext],
  )

  const handleCreateAndOpen = useCreateAndOpen(
    onCreateAndOpenNote,
    (title) => (onAddAfterCreate ?? onAdd)(canonicalRefForTitle({ title, ...lookupContext })),
    dismiss,
  )

  const handleFallback = useCallback(() => {
    if (!trimmed) return
    selectAndClose(canonicalRefForTitle({ title: trimmed, ...lookupContext }))
  }, [trimmed, selectAndClose, lookupContext])

  return { selectEntryAndClose, handleCreateAndOpen, handleFallback }
}

function useInlineAddNoteState(props: InlineAddNoteProps) {
  const [active, setActive] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const dismiss = useCallback(() => {
    setQuery('')
    setActive(false)
  }, [])

  const actions = useInlineAddNoteActions(props, query, dismiss)
  const { search, handleKeyDown, showDropdown } = useRelationshipSearch({
    entries: props.entries,
    query,
    focused: active,
    hasCreator: !!props.onCreateAndOpenNote,
    onCreate: actions.handleCreateAndOpen,
    onSelectEntry: actions.selectEntryAndClose,
    onFallback: actions.handleFallback,
    onEscape: dismiss,
  })

  useEffect(() => {
    if (active) inputRef.current?.focus()
  }, [active])

  return { active, setActive, query, setQuery, inputRef, search, dismiss, handleKeyDown, showDropdown, ...actions }
}

type InlineAddNoteState = ReturnType<typeof useInlineAddNoteState>

function InlineAddNoteTrigger({ locale, onActivate }: { locale: AppLocale; onActivate: () => void }) {
  return (
    <button
      type="button"
      className="mt-1 w-full border border-dashed border-border bg-transparent text-left text-muted-foreground cursor-pointer hover:border-foreground hover:text-foreground"
      style={{ borderRadius: 6, padding: '6px 10px', fontSize: 12 }}
      onClick={onActivate}
      data-testid="add-relation-ref"
    >
      {translate(locale, 'inspector.relationship.add')}
    </button>
  )
}

type InlineAddNoteFieldProps = {
  inputRef: RefObject<HTMLInputElement | null>
  locale: AppLocale
  query: string
  onQueryChange: (query: string) => void
  onKeyDown: KeyboardEventHandler<HTMLInputElement>
  onDismiss: () => void
}

function InlineAddNoteField({ inputRef, locale, query, onQueryChange, onKeyDown, onDismiss }: InlineAddNoteFieldProps) {
  return (
    <div className="group/add relative flex items-center">
      <input
        ref={inputRef}
        className="w-full border border-border bg-transparent text-foreground"
        style={{
          borderRadius: 6,
          outline: 'none',
          minWidth: 0,
          padding: '6px 10px',
          fontSize: 12,
        }}
        placeholder={translate(locale, 'inspector.relationship.noteTitle')}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={onKeyDown}
        data-testid="add-relation-ref-input"
      />
      <button
        type="button"
        className="absolute right-1 top-1/2 -translate-y-1/2 border-none bg-transparent p-0.5 text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/add:opacity-100"
        onClick={onDismiss}
      >
        <X size={12} />
      </button>
    </div>
  )
}

function InlineAddNoteEditor({ props, state }: { props: InlineAddNoteProps; state: InlineAddNoteState }) {
  const { handleCreateAndOpen } = state
  return (
    <div className="relative mt-1">
      <InlineAddNoteField
        inputRef={state.inputRef}
        locale={props.locale}
        query={state.query}
        onQueryChange={state.setQuery}
        onKeyDown={state.handleKeyDown}
        onDismiss={state.dismiss}
      />
      {state.showDropdown && (
        <SearchDropdownWithCreate
          search={state.search}
          onSelect={state.selectEntryAndClose}
          query={state.query}
          entries={props.entries}
          onCreateAndOpen={
            props.onCreateAndOpenNote
              ? (title) => {
                  handleCreateAndOpen(title)
                }
              : undefined
          }
          locale={props.locale}
        />
      )}
    </div>
  )
}

export function InlineAddNote(props: InlineAddNoteProps) {
  const state = useInlineAddNoteState(props)
  if (!state.active) {
    return <InlineAddNoteTrigger locale={props.locale} onActivate={() => state.setActive(true)} />
  }
  return <InlineAddNoteEditor props={props} state={state} />
}

export type NoteTargetInputProps = {
  entries: VaultEntry[]
  value: string
  onChange: (v: string) => void
  onSelectEntry?: (entry: VaultEntry) => void
  onSubmit?: () => void
  onCancel?: () => void
  onCreateAndOpenNote?: NoteCreator
  onSubmitWithCreate?: (title: string) => void
  locale: AppLocale
}

function useNoteTargetInputState(props: NoteTargetInputProps) {
  const { onChange, onSelectEntry, onCancel } = props
  const [focused, setFocused] = useState(false)

  const selectEntry = useCallback(
    (entry: VaultEntry) => {
      onSelectEntry?.(entry)
      if (!onSelectEntry) onChange(entry.title)
      setFocused(false)
    },
    [onChange, onSelectEntry],
  )

  const handleEscape = useCallback(() => {
    onCancel?.()
  }, [onCancel])

  const searchState = useRelationshipSearch({
    entries: props.entries,
    query: props.value,
    focused,
    hasCreator: !!props.onCreateAndOpenNote,
    onCreate: props.onSubmitWithCreate,
    onSelectEntry: selectEntry,
    onFallback: props.onSubmit,
    onEscape: handleEscape,
  })

  return { ...searchState, setFocused, selectEntry }
}

export function NoteTargetInput(props: NoteTargetInputProps) {
  const { entries, value, locale, onChange, onCreateAndOpenNote, onSubmitWithCreate } = props
  const { search, handleKeyDown, showDropdown, setFocused, selectEntry } = useNoteTargetInputState(props)

  return (
    <div className="relative">
      <input
        className="w-full border border-border bg-transparent px-2 py-1 text-xs text-foreground"
        style={{ borderRadius: 4, outline: 'none' }}
        placeholder={translate(locale, 'inspector.relationship.noteTitle')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={handleKeyDown}
      />
      {showDropdown && (
        <SearchDropdownWithCreate
          search={search}
          onSelect={selectEntry}
          query={value}
          entries={entries}
          onCreateAndOpen={onCreateAndOpenNote ? (title) => onSubmitWithCreate?.(title) : undefined}
          locale={locale}
        />
      )}
    </div>
  )
}
