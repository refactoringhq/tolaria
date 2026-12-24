import { useMemo, useCallback, type ReactNode } from 'react'
import type { VaultEntry } from '../../types'
import type { ParsedFrontmatter } from '../../utils/frontmatter'
import { resolveRefProps } from './shared'
import { LinkButton } from './LinkButton'
import {
  PROPERTY_PANEL_GRID_STYLE,
  PROPERTY_PANEL_LABEL_CLASS_NAME,
  PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME,
} from '../propertyPanelLayout'
import { humanizePropertyKey } from '../../utils/propertyLabels'
import { translate, type AppLocale } from '../../lib/i18n'
import {
  buildTypeDerivedRelationshipEntries,
  extractRelationshipRefs,
  inferVaultPath,
  relationshipRefsForKey,
  updateRefsForAddition,
  updateRefsForRemoval,
  type NoteCreator,
  type PropertyAdder,
  type RelationshipEntryGroup,
  type RelationshipPanelEditHandlers,
} from './relationshipRefs'
import { InlineAddNote } from './RelationshipNoteInputs'
import { AddRelationshipForm } from './AddRelationshipForm'

const RELATIONSHIP_SECTION_ROW_CLASS_NAME = 'flex min-w-0 flex-col gap-1 px-1.5'
const RELATIONSHIPS_PANEL_GRID_CLASS_NAME = 'grid min-w-0 gap-x-2 gap-y-3'
const RELATIONSHIP_SECTION_LABEL_TEXT_CLASS_NAME = 'min-w-0 flex-1 truncate'
const RELATIONSHIP_SECTION_VALUE_CLASS_NAME = 'min-w-0'
const RELATIONSHIP_ACTION_ROW_CLASS_NAME = 'min-w-0 px-1.5'
const SUGGESTED_RELATIONSHIPS = ['belongs_to', 'related_to', 'has'] as const

type RelationshipSectionRowProps = {
  label: string
  children: ReactNode
  dataTestId?: string
  locale: AppLocale
  placeholder?: boolean
}

function RelationshipSectionRow({ label, children, dataTestId, placeholder = false }: RelationshipSectionRowProps) {
  const labelClassName = placeholder ? PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME : PROPERTY_PANEL_LABEL_CLASS_NAME
  const labelTextClassName = placeholder
    ? `${RELATIONSHIP_SECTION_LABEL_TEXT_CLASS_NAME} text-text-muted`
    : RELATIONSHIP_SECTION_LABEL_TEXT_CLASS_NAME

  return (
    <div className={RELATIONSHIP_SECTION_ROW_CLASS_NAME} style={{ gridColumn: '1 / -1' }} data-testid={dataTestId}>
      <span className={labelClassName} data-testid="relationship-section-label">
        <span className={labelTextClassName}>{humanizePropertyKey(label)}</span>
      </span>
      <div className={RELATIONSHIP_SECTION_VALUE_CLASS_NAME}>{children}</div>
    </div>
  )
}

function RelationshipActionRow({ children }: { children: ReactNode }) {
  return (
    <div className={RELATIONSHIP_ACTION_ROW_CLASS_NAME} style={{ gridColumn: '1 / -1' }}>
      <div className={RELATIONSHIP_SECTION_VALUE_CLASS_NAME}>{children}</div>
    </div>
  )
}

type RelationshipGroupProps = {
  label: string
  refs: string[]
  entries: VaultEntry[]
  typeEntryMap: Record<string, VaultEntry>
  vaultPath: string
  sourceEntry?: VaultEntry
  onNavigate: (target: string) => void
  onRemoveRef?: (ref: string) => void
  onAddRef?: (ref: string) => void
  onAddRefAfterCreate?: (ref: string) => void
  onCreateAndOpenNote?: NoteCreator
  locale: AppLocale
}

function RelationshipRefLinks({ refs, entries, typeEntryMap, onNavigate, onRemoveRef }: RelationshipGroupProps) {
  return (
    <div className="flex flex-col gap-1">
      {refs.map((ref) => {
        const props = resolveRefProps(ref, entries, typeEntryMap)
        return (
          <LinkButton
            key={`${ref}-${props.target}`}
            {...props}
            onClick={() => onNavigate(props.target)}
            onRemove={onRemoveRef ? () => onRemoveRef(ref) : undefined}
          />
        )
      })}
    </div>
  )
}

function RelationshipGroup(options: RelationshipGroupProps) {
  const { label, refs, locale, onAddRef } = options
  if (refs.length === 0) return null
  return (
    <RelationshipSectionRow label={label} locale={locale}>
      <RelationshipRefLinks {...options} />
      {onAddRef && (
        <InlineAddNote
          entries={options.entries}
          sourceEntry={options.sourceEntry}
          vaultPath={options.vaultPath}
          onAdd={onAddRef}
          onAddAfterCreate={options.onAddRefAfterCreate}
          onCreateAndOpenNote={options.onCreateAndOpenNote}
          locale={locale}
        />
      )}
    </RelationshipSectionRow>
  )
}

function applyRelationshipAddition(
  key: string,
  existingRefs: string[],
  ref: string,
  onUpdateProperty?: PropertyAdder,
): void {
  if (!onUpdateProperty) return
  const result = updateRefsForAddition(existingRefs, ref)
  if (result !== false) onUpdateProperty(key, result)
}

function applyRelationshipRemoval({
  existingRefs,
  key,
  onDeleteProperty,
  onUpdateProperty,
  refToRemove,
}: {
  existingRefs: string[]
  key: string
  onDeleteProperty: NonNullable<RelationshipPanelEditHandlers['onDeleteProperty']>
  onUpdateProperty: PropertyAdder
  refToRemove: string
}): void {
  const result = updateRefsForRemoval(existingRefs, refToRemove)
  if (result === null) onDeleteProperty(key)
  else onUpdateProperty(key, result)
}

function useRelationshipAddMutation(relationshipEntries: RelationshipEntryGroup[], onUpdateProperty?: PropertyAdder) {
  return useCallback(
    (key: string, ref: string) => {
      const existingRefs = relationshipRefsForKey(relationshipEntries, key) ?? []
      applyRelationshipAddition(key, existingRefs, ref, onUpdateProperty)
    },
    [relationshipEntries, onUpdateProperty],
  )
}

function useRelationshipRemoveMutation(
  relationshipEntries: RelationshipEntryGroup[],
  handlers: Pick<RelationshipPanelEditHandlers, 'onUpdateProperty' | 'onDeleteProperty'>,
) {
  const { onUpdateProperty, onDeleteProperty } = handlers

  return useCallback(
    (key: string, refToRemove: string) => {
      if (!onUpdateProperty || !onDeleteProperty) return
      const existingRefs = relationshipRefsForKey(relationshipEntries, key)
      if (!existingRefs) return
      applyRelationshipRemoval({ existingRefs, key, onDeleteProperty, onUpdateProperty, refToRemove })
    },
    [relationshipEntries, onUpdateProperty, onDeleteProperty],
  )
}

function useRelationshipMutations(relationshipEntries: RelationshipEntryGroup[], handlers: RelationshipPanelEditHandlers) {
  const { onUpdateProperty, onUpdatePropertyAfterCreate, onDeleteProperty } = handlers
  const handleRemoveRef = useRelationshipRemoveMutation(relationshipEntries, {
    onDeleteProperty,
    onUpdateProperty,
  })
  const handleAddRef = useRelationshipAddMutation(relationshipEntries, onUpdateProperty)
  const handleAddRefAfterCreate = useRelationshipAddMutation(
    relationshipEntries,
    onUpdatePropertyAfterCreate ?? onUpdateProperty,
  )

  return {
    handleRemoveRef,
    handleAddRef,
    handleAddRefAfterCreate,
    canEdit: Boolean(onUpdateProperty && onDeleteProperty),
  }
}

function useMissingSuggestedRelationships(relationshipEntries: RelationshipEntryGroup[], onAddProperty?: PropertyAdder) {
  const existingRelKeys = useMemo(
    () => new Set(relationshipEntries.map((g) => g.key.toLowerCase())),
    [relationshipEntries],
  )
  return useMemo(
    () => (onAddProperty ? SUGGESTED_RELATIONSHIPS.filter((r) => !existingRelKeys.has(r.toLowerCase())) : []),
    [onAddProperty, existingRelKeys],
  )
}

type DynamicRelationshipsPanelProps = RelationshipPanelEditHandlers & {
  entry?: VaultEntry
  frontmatter: ParsedFrontmatter
  entries: VaultEntry[]
  typeEntryMap: Record<string, VaultEntry>
  vaultPath?: string
  onNavigate: (target: string) => void
  onCreateAndOpenNote?: NoteCreator
  locale?: AppLocale
}

function useRelationshipPanelState(options: DynamicRelationshipsPanelProps) {
  const { entry, frontmatter, entries, vaultPath } = options
  const relationshipEntries = useMemo(() => extractRelationshipRefs(frontmatter), [frontmatter])
  const typeDerivedRelationshipEntries = useMemo(
    () => buildTypeDerivedRelationshipEntries({ entry, entries, frontmatter, relationshipEntries }),
    [entry, entries, frontmatter, relationshipEntries],
  )
  const resolvedVaultPath = useMemo(() => vaultPath ?? inferVaultPath(entries), [vaultPath, entries])
  const mutations = useRelationshipMutations(relationshipEntries, {
    onUpdateProperty: options.onUpdateProperty,
    onUpdatePropertyAfterCreate: options.onUpdatePropertyAfterCreate,
    onDeleteProperty: options.onDeleteProperty,
  })
  const missingSuggestedRels = useMissingSuggestedRelationships(
    [...relationshipEntries, ...typeDerivedRelationshipEntries],
    options.onAddProperty,
  )

  return { relationshipEntries, typeDerivedRelationshipEntries, resolvedVaultPath, missingSuggestedRels, ...mutations }
}

type RelationshipPanelState = ReturnType<typeof useRelationshipPanelState>

type PanelSectionProps = {
  options: DynamicRelationshipsPanelProps
  state: RelationshipPanelState
  locale: AppLocale
}

function DisabledLinkButton({ locale }: { locale: AppLocale }) {
  return (
    <button
      type="button"
      className="mt-2 w-full border border-border bg-transparent text-center text-muted-foreground"
      style={{
        borderRadius: 6,
        padding: '6px 12px',
        fontSize: 12,
        opacity: 0.5,
        cursor: 'not-allowed',
      }}
      disabled
    >
      {translate(locale, 'inspector.relationship.addRelationship')}
    </button>
  )
}

type SuggestedRelationshipSlotProps = {
  label: string
  section: PanelSectionProps
  onAddProperty: PropertyAdder
  dataTestId?: string
}

function SuggestedRelationshipSlot({
  label,
  section,
  onAddProperty,
  dataTestId = 'suggested-relationship',
}: SuggestedRelationshipSlotProps) {
  const { options, state, locale } = section
  const addAfterCreate = options.onAddPropertyAfterCreate ?? onAddProperty
  return (
    <RelationshipSectionRow label={label} dataTestId={dataTestId} locale={locale} placeholder>
      <InlineAddNote
        entries={options.entries}
        sourceEntry={options.entry}
        vaultPath={state.resolvedVaultPath}
        onAdd={(ref) => onAddProperty(label, ref)}
        onAddAfterCreate={(ref) => addAfterCreate(label, ref)}
        onCreateAndOpenNote={options.onCreateAndOpenNote}
        locale={locale}
      />
    </RelationshipSectionRow>
  )
}

function ExistingRelationshipGroups(section: PanelSectionProps) {
  const { options, state, locale } = section
  const { canEdit, handleRemoveRef, handleAddRef, handleAddRefAfterCreate } = state
  return (
    <>
      {state.relationshipEntries.map(({ key, refs }) => (
        <RelationshipGroup
          key={key}
          label={key}
          refs={refs}
          entries={options.entries}
          typeEntryMap={options.typeEntryMap}
          vaultPath={state.resolvedVaultPath}
          onNavigate={options.onNavigate}
          sourceEntry={options.entry}
          onRemoveRef={canEdit ? (ref) => handleRemoveRef(key, ref) : undefined}
          onAddRef={canEdit ? (ref) => handleAddRef(key, ref) : undefined}
          onAddRefAfterCreate={canEdit ? (ref) => handleAddRefAfterCreate(key, ref) : undefined}
          onCreateAndOpenNote={canEdit ? options.onCreateAndOpenNote : undefined}
          locale={locale}
        />
      ))}
    </>
  )
}

function SuggestedRelationshipSlots(section: PanelSectionProps) {
  const { onAddProperty } = section.options
  if (!onAddProperty) return null
  return (
    <>
      {section.state.typeDerivedRelationshipEntries.map(({ key }) => (
        <SuggestedRelationshipSlot
          key={`type-derived:${key}`}
          label={key}
          section={section}
          onAddProperty={onAddProperty}
          dataTestId="type-derived-relationship"
        />
      ))}
      {section.state.missingSuggestedRels.map((label) => (
        <SuggestedRelationshipSlot key={label} label={label} section={section} onAddProperty={onAddProperty} />
      ))}
    </>
  )
}

function AddRelationshipRow({ options, state, locale }: PanelSectionProps) {
  return (
    <RelationshipActionRow>
      {options.onAddProperty ? (
        <AddRelationshipForm
          entries={options.entries}
          sourceEntry={options.entry}
          vaultPath={state.resolvedVaultPath}
          onAddProperty={options.onAddProperty}
          onAddPropertyAfterCreate={options.onAddPropertyAfterCreate}
          onCreateAndOpenNote={options.onCreateAndOpenNote}
          locale={locale}
        />
      ) : (
        <DisabledLinkButton locale={locale} />
      )}
    </RelationshipActionRow>
  )
}

export function DynamicRelationshipsPanel(options: DynamicRelationshipsPanelProps) {
  const state = useRelationshipPanelState(options)
  const section: PanelSectionProps = { options, state, locale: options.locale ?? 'en' }

  return (
    <div
      className={RELATIONSHIPS_PANEL_GRID_CLASS_NAME}
      style={PROPERTY_PANEL_GRID_STYLE}
      data-testid="relationships-panel-grid"
    >
      <ExistingRelationshipGroups {...section} />
      <SuggestedRelationshipSlots {...section} />
      <AddRelationshipRow {...section} />
    </div>
  )
}
