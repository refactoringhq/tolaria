import { useCallback, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import type { VaultEntry } from '../../types'
import { translate, type AppLocale } from '../../lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  canonicalRefForEntry,
  canonicalRefForTitle,
  type NoteCreator,
  type PropertyAdder,
  type RelationshipLookupContext,
} from './relationshipRefs'
import { useCreateAndOpen } from './useRelationshipSearch'
import { NoteTargetInput } from './RelationshipNoteInputs'

export interface AddRelationshipFormProps {
  entries: VaultEntry[]
  sourceEntry?: VaultEntry
  vaultPath: string
  onAddProperty: PropertyAdder
  onAddPropertyAfterCreate?: PropertyAdder
  onCreateAndOpenNote?: NoteCreator
  locale: AppLocale
}

function AddRelationshipButton({ locale, onClick }: { locale: AppLocale; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      className="mt-2 h-auto w-full justify-center px-3 py-1.5 text-xs text-muted-foreground"
      onClick={onClick}
    >
      {translate(locale, 'inspector.relationship.addRelationship')}
    </Button>
  )
}

type RelationshipKeyInputProps = {
  inputRef: RefObject<HTMLInputElement | null>
  locale: AppLocale
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  onCancel: () => void
}

function RelationshipKeyInput({ inputRef, locale, value, onChange, onSubmit, onCancel }: RelationshipKeyInputProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') onSubmit()
    if (event.key === 'Escape') onCancel()
  }

  return (
    <Input
      ref={inputRef}
      autoFocus
      placeholder={translate(locale, 'inspector.relationship.name')}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={handleKeyDown}
      className="h-7 text-xs"
    />
  )
}

type AddRelationshipActionsProps = {
  canSubmit: boolean
  locale: AppLocale
  onCancel: () => void
  onSubmit: () => void
}

function AddRelationshipActions({ canSubmit, locale, onCancel, onSubmit }: AddRelationshipActionsProps) {
  return (
    <div className="flex gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 flex-1 text-xs"
        onClick={onSubmit}
        disabled={!canSubmit}
        data-testid="submit-add-relationship"
      >
        {translate(locale, 'inspector.relationship.add')}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 px-2 text-xs text-muted-foreground"
        onClick={onCancel}
      >
        {translate(locale, 'common.cancel')}
      </Button>
    </div>
  )
}

function useAddRelationshipFields() {
  const [relKey, setRelKey] = useState('')
  const [relTarget, setRelTarget] = useState('')
  const [selectedTargetEntry, setSelectedTargetEntry] = useState<VaultEntry | null>(null)
  const [showForm, setShowForm] = useState(false)
  const keyInputRef = useRef<HTMLInputElement>(null)

  const resetForm = useCallback(() => {
    setShowForm(false)
    setRelKey('')
    setRelTarget('')
    setSelectedTargetEntry(null)
  }, [])

  const openForm = useCallback(() => {
    setShowForm(true)
    setTimeout(() => keyInputRef.current?.focus(), 0)
  }, [])

  const handleTargetChange = useCallback((value: string) => {
    setRelTarget(value)
    setSelectedTargetEntry(null)
  }, [])

  const handleTargetEntrySelected = useCallback((entry: VaultEntry) => {
    setSelectedTargetEntry(entry)
    setRelTarget(entry.title)
  }, [])

  return {
    relKey,
    setRelKey,
    relTarget,
    selectedTargetEntry,
    showForm,
    keyInputRef,
    resetForm,
    openForm,
    handleTargetChange,
    handleTargetEntrySelected,
  }
}

type AddRelationshipFields = ReturnType<typeof useAddRelationshipFields>

function resolveTargetRef(
  lookup: RelationshipLookupContext,
  target: { title: string; selectedEntry: VaultEntry | null; overridden: boolean },
): string {
  if (!target.overridden && target.selectedEntry) {
    return canonicalRefForEntry({ entry: target.selectedEntry, ...lookup })
  }
  return canonicalRefForTitle({ title: target.title, ...lookup })
}

function useAddRelationshipSubmit(props: AddRelationshipFormProps, fields: AddRelationshipFields) {
  const { entries, sourceEntry, vaultPath, onAddProperty, onAddPropertyAfterCreate } = props
  const { relKey, relTarget, selectedTargetEntry, resetForm } = fields

  const submitForm = useCallback(
    (targetOverride?: string) => {
      const key = relKey.trim()
      const rawTarget = (targetOverride ?? relTarget).trim()
      if (!key || !rawTarget) return
      const ref = resolveTargetRef(
        { entries, sourceEntry, vaultPath },
        { title: rawTarget, selectedEntry: selectedTargetEntry, overridden: Boolean(targetOverride) },
      )
      onAddProperty(key, ref)
      resetForm()
    },
    [relKey, relTarget, selectedTargetEntry, entries, sourceEntry, vaultPath, onAddProperty, resetForm],
  )

  const addPropertyForKey = useCallback(
    (title: string) => {
      const key = relKey.trim()
      if (key) (onAddPropertyAfterCreate ?? onAddProperty)(key, canonicalRefForTitle({ title, entries, sourceEntry, vaultPath }))
    },
    [relKey, entries, sourceEntry, vaultPath, onAddProperty, onAddPropertyAfterCreate],
  )

  const handleCreateAndSubmit = useCreateAndOpen(props.onCreateAndOpenNote, addPropertyForKey, resetForm)
  return { submitForm, handleCreateAndSubmit }
}

export function AddRelationshipForm(props: AddRelationshipFormProps) {
  const { entries, locale, onCreateAndOpenNote } = props
  const fields = useAddRelationshipFields()
  const { submitForm, handleCreateAndSubmit } = useAddRelationshipSubmit(props, fields)
  const { relKey, relTarget, resetForm } = fields

  if (!fields.showForm) {
    return <AddRelationshipButton locale={locale} onClick={fields.openForm} />
  }

  return (
    <div className="mt-2 flex flex-col gap-1.5">
      <RelationshipKeyInput
        inputRef={fields.keyInputRef}
        locale={locale}
        value={relKey}
        onChange={fields.setRelKey}
        onSubmit={() => submitForm()}
        onCancel={resetForm}
      />
      <NoteTargetInput
        entries={entries}
        value={relTarget}
        onChange={fields.handleTargetChange}
        onSelectEntry={fields.handleTargetEntrySelected}
        onSubmit={submitForm}
        onCancel={resetForm}
        onCreateAndOpenNote={onCreateAndOpenNote}
        onSubmitWithCreate={handleCreateAndSubmit}
        locale={locale}
      />
      <AddRelationshipActions
        canSubmit={!!relKey.trim() && !!relTarget.trim()}
        locale={locale}
        onSubmit={() => submitForm()}
        onCancel={resetForm}
      />
    </div>
  )
}
