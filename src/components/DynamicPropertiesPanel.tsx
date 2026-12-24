import { Plus } from '@phosphor-icons/react'
import { useMemo, useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { VaultEntry, WorkspaceIdentity } from '../types'
import type { FrontmatterValue } from './Inspector'
import type { ParsedFrontmatter } from '../utils/frontmatter'
import { usePropertyPanelState } from '../hooks/usePropertyPanelState'
import { getEffectiveDisplayMode, detectPropertyType, DISPLAY_MODE_ICONS } from '../utils/propertyTypes'
import { SmartPropertyValueCell, DisplayModeSelector } from './PropertyValueCells'
import { TypeSelector } from './TypeSelector'
import { FormatSelector } from './FormatSelector'
import { WorkspaceSelector } from './WorkspaceSelector'
import { AddPropertyForm } from './AddPropertyForm'
import type { PropertyDisplayMode } from '../utils/propertyTypes'
import { FOCUS_NOTE_ICON_PROPERTY_EVENT } from './noteIconPropertyEvents'
import {
  PROPERTY_PANEL_GRID_STYLE,
  PROPERTY_PANEL_INTERACTIVE_ROW_CLASS_NAME,
  PROPERTY_PANEL_LABEL_CLASS_NAME,
  PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME,
  PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME,
  PROPERTY_PANEL_PLACEHOLDER_VALUE_CLASS_NAME,
  PROPERTY_PANEL_ROW_STYLE,
} from './propertyPanelLayout'
import { humanizePropertyKey } from '../utils/propertyLabels'
import { translate, type AppLocale } from '../lib/i18n'
import { canonicalSystemMetadataKey, hasSystemMetadataKey } from '../utils/systemMetadata'
import { noteFormatFromFrontmatter, type NoteFormat } from '../utils/noteFormat'
import { SUGGESTED_PROPERTY_SLOTS } from '../utils/workspaceSuggestionContracts'

// eslint-disable-next-line react-refresh/only-export-components -- utility co-located with component
export function containsWikilinks(value: FrontmatterValue): boolean {
  if (typeof value === 'string') return /^\[\[.*\]\]$/.test(value)
  if (Array.isArray(value)) return value.some((v) => typeof v === 'string' && /^\[\[.*\]\]$/.test(v))
  return false
}

const PROPERTY_ROW_CLASS_NAME =
  'group/prop grid min-h-7 min-w-0 grid-cols-2 items-center gap-2 rounded px-1.5 outline-none transition-colors hover:bg-muted focus:bg-muted focus:ring-1 focus:ring-primary'

type PropertyRowHandlers = {
  onStartEdit: (key: string | null) => void
  onSave: (key: string, value: string) => void
  onSaveList: (key: string, items: string[]) => void
  onUpdate?: (key: string, value: FrontmatterValue) => void
  onDelete?: (key: string) => void
  onDisplayModeChange: (key: string, mode: PropertyDisplayMode | null) => void
}

type PropertyRowProps = PropertyRowHandlers & {
  propKey: string
  value: FrontmatterValue
  editingKey: string | null
  displayMode: PropertyDisplayMode
  autoMode: PropertyDisplayMode
  vaultStatuses: string[]
  vaultTags: string[]
  locale: AppLocale
}

function PropertyRowLabel(props: PropertyRowProps) {
  const { propKey, onDelete } = props
  return (
    <span className={PROPERTY_PANEL_LABEL_CLASS_NAME}>
      <DisplayModeSelector
        propKey={propKey}
        currentMode={props.displayMode}
        autoMode={props.autoMode}
        onSelect={props.onDisplayModeChange}
      />
      <span className="min-w-0 flex-1 truncate">{humanizePropertyKey(propKey)}</span>
      {onDelete && (
        <button
          type="button"
          className="border-none bg-transparent p-0 text-sm leading-none text-muted-foreground opacity-0 transition-all hover:text-[var(--accent-red)] group-hover/prop:opacity-100"
          onClick={() => onDelete(propKey)}
          title={translate(props.locale, 'inspector.properties.deleteProperty')}
        >
          &times;
        </button>
      )}
    </span>
  )
}

function PropertyRow(props: PropertyRowProps) {
  return (
    <div className={PROPERTY_ROW_CLASS_NAME} style={PROPERTY_PANEL_ROW_STYLE} data-testid="editable-property">
      <PropertyRowLabel {...props} />
      <div className="min-w-0">
        <SmartPropertyValueCell
          propKey={props.propKey}
          value={props.value}
          displayMode={props.displayMode}
          isEditing={props.editingKey === props.propKey}
          locale={props.locale}
          vaultStatuses={props.vaultStatuses}
          vaultTags={props.vaultTags}
          onStartEdit={props.onStartEdit}
          onSave={props.onSave}
          onSaveList={props.onSaveList}
          onUpdate={props.onUpdate}
        />
      </div>
    </div>
  )
}

function AddPropertyButton({
  locale,
  onClick,
  disabled,
}: {
  locale: AppLocale
  onClick: () => void
  disabled: boolean
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={PROPERTY_PANEL_INTERACTIVE_ROW_CLASS_NAME}
      style={PROPERTY_PANEL_ROW_STYLE}
      onClick={onClick}
      disabled={disabled}
      data-testid="add-property-row"
    >
      <span className={PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME}>
        <span className={PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME} data-testid="add-property-icon-slot">
          <Plus className="size-3.5" aria-hidden="true" />
        </span>
        <span className="min-w-0 truncate">{translate(locale, 'inspector.properties.addProperty')}</span>
      </span>
      <span aria-hidden="true" className={PROPERTY_PANEL_PLACEHOLDER_VALUE_CLASS_NAME} />
    </Button>
  )
}

const SUGGESTED_PROPERTIES = SUGGESTED_PROPERTY_SLOTS

const SUGGESTED_PROPERTY_MODES: Record<string, PropertyDisplayMode> = {
  status: 'status',
  date: 'date',
  url: 'url',
  icon: 'text',
}

function getSuggestedDisplayMode(key: string): PropertyDisplayMode {
  return (Reflect.get(SUGGESTED_PROPERTY_MODES, key) as PropertyDisplayMode | undefined) ?? 'text'
}

function resolveMissingTypeName(entryIsA: string | null | undefined, availableTypes: string[]): string | null {
  const trimmed = entryIsA?.trim()
  if (!trimmed) return null
  return availableTypes.includes(trimmed) ? null : trimmed
}

function SuggestedPropertySlot({
  label,
  displayMode,
  onAdd,
}: {
  label: string
  displayMode: PropertyDisplayMode
  onAdd: () => void
}) {
  const SuggestedIcon = Reflect.get(DISPLAY_MODE_ICONS, displayMode) as typeof Plus

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={PROPERTY_PANEL_INTERACTIVE_ROW_CLASS_NAME}
      style={PROPERTY_PANEL_ROW_STYLE}
      onClick={onAdd}
      data-testid="suggested-property"
    >
      <span className={PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME}>
        <span className={PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME} data-testid="suggested-property-icon-slot">
          <SuggestedIcon
            className="size-3.5 shrink-0 text-text-muted"
            data-testid={`suggested-property-icon-${displayMode}`}
          />
        </span>
        <span className="min-w-0 truncate">{label}</span>
      </span>
      <span className={PROPERTY_PANEL_PLACEHOLDER_VALUE_CLASS_NAME}>{'\u2014'}</span>
    </Button>
  )
}

type TypeDerivedPropertySlotProps = Omit<PropertyRowProps, 'value' | 'onDelete'>

function TypeDerivedPropertySlot(options: TypeDerivedPropertySlotProps) {
  const { propKey, editingKey, displayMode, onStartEdit, onUpdate } = options
  if (editingKey === propKey) return <PropertyRow {...options} value="" />

  const PlaceholderIcon = Reflect.get(DISPLAY_MODE_ICONS, displayMode) as typeof Plus

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={PROPERTY_PANEL_INTERACTIVE_ROW_CLASS_NAME}
      style={PROPERTY_PANEL_ROW_STYLE}
      onClick={() => onStartEdit(propKey)}
      disabled={!onUpdate}
      data-testid="type-derived-property"
    >
      <span className={PROPERTY_PANEL_PLACEHOLDER_LABEL_CLASS_NAME}>
        <span className={PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME} data-testid="type-derived-property-icon-slot">
          <PlaceholderIcon
            className="size-3.5 shrink-0 text-text-muted"
            data-testid={`type-derived-property-icon-${displayMode}`}
          />
        </span>
        <span className="min-w-0 truncate text-text-muted">{humanizePropertyKey(propKey)}</span>
      </span>
      <span className={PROPERTY_PANEL_PLACEHOLDER_VALUE_CLASS_NAME}>{'\u2014'}</span>
    </Button>
  )
}

function getExistingPropertyKeys(
  propertyEntries: [string, FrontmatterValue][],
  frontmatter: ParsedFrontmatter,
): Set<string> {
  const keys = new Set(propertyEntries.map(([key]) => key.toLowerCase()))
  for (const key of Object.keys(frontmatter)) keys.add(key.toLowerCase())
  if (hasSystemMetadataKey(keys, '_icon')) keys.add('icon')
  return keys
}

function getMissingSuggestedProperties(
  canAddProperty: boolean,
  existingKeys: Set<string>,
  pendingSuggestedKey: string | null,
) {
  if (!canAddProperty) return []

  return SUGGESTED_PROPERTIES.filter(({ key }) => !existingKeys.has(key.toLowerCase()) && key !== pendingSuggestedKey)
}

function useFocusNoteIconProperty({
  onAddProperty,
  setEditingKey,
  setPendingSuggestedKey,
}: {
  onAddProperty?: (key: string, value: FrontmatterValue) => void
  setEditingKey: (key: string | null) => void
  setPendingSuggestedKey: (key: string | null) => void
}) {
  useEffect(() => {
    const handleFocusNoteIcon = () => {
      if (!onAddProperty) return
      setPendingSuggestedKey('icon')
      setEditingKey('icon')
    }

    window.addEventListener(FOCUS_NOTE_ICON_PROPERTY_EVENT, handleFocusNoteIcon)
    return () => window.removeEventListener(FOCUS_NOTE_ICON_PROPERTY_EVENT, handleFocusNoteIcon)
  }, [onAddProperty, setEditingKey, setPendingSuggestedKey])
}

function useSuggestedPropertyActions({
  onAddProperty,
  setEditingKey,
  setPendingSuggestedKey,
}: {
  onAddProperty?: (key: string, value: FrontmatterValue) => void
  setEditingKey: (key: string | null) => void
  setPendingSuggestedKey: (key: string | null) => void
}) {
  const handleSuggestedAdd = useCallback(
    (key: string) => {
    if (!onAddProperty) return
    setPendingSuggestedKey(key)
    setEditingKey(key)
    },
    [onAddProperty, setEditingKey, setPendingSuggestedKey],
  )

  const handlePendingSuggestedEdit = useCallback(
    (key: string | null) => {
    setEditingKey(key)
    if (key === null) setPendingSuggestedKey(null)
    },
    [setEditingKey, setPendingSuggestedKey],
  )

  const handleSaveSuggestedValue = useCallback(
    (key: string, newValue: string) => {
    setEditingKey(null)
    setPendingSuggestedKey(null)
    if (!onAddProperty) {
      return
    }
    const trimmed = newValue.trim()
    if (!trimmed) {
      return
    }
    onAddProperty(key === 'icon' ? canonicalSystemMetadataKey(key) : key, trimmed)
    },
    [onAddProperty, setEditingKey, setPendingSuggestedKey],
  )

  return {
    handlePendingSuggestedEdit,
    handleSaveSuggestedValue,
    handleSuggestedAdd,
  }
}

type PropertyRowsContext = PropertyRowHandlers & {
  editingKey: string | null
  vaultStatuses: string[]
  vaultTagsByKey: Record<string, string[]>
  locale: AppLocale
}

type PropertyEntryRowsProps = PropertyRowsContext & {
  source: 'frontmatter' | 'type-derived'
  entries: [string, FrontmatterValue][]
  displayOverrides: Record<string, PropertyDisplayMode>
}

function vaultTagsForKey(vaultTagsByKey: Record<string, string[]>, key: string): string[] {
  return (Reflect.get(vaultTagsByKey, key) as string[] | undefined) ?? []
}

function buildRowProps(context: PropertyRowsContext, propKey: string, modes: { displayMode: PropertyDisplayMode; autoMode: PropertyDisplayMode }) {
  return {
    propKey,
    editingKey: context.editingKey,
    displayMode: modes.displayMode,
    autoMode: modes.autoMode,
    vaultStatuses: context.vaultStatuses,
    vaultTags: vaultTagsForKey(context.vaultTagsByKey, propKey),
    onStartEdit: context.onStartEdit,
    onSave: context.onSave,
    onSaveList: context.onSaveList,
    onUpdate: context.onUpdate,
    onDisplayModeChange: context.onDisplayModeChange,
    locale: context.locale,
  }
}

function PropertyEntryRow({ options, propKey, value }: { options: PropertyEntryRowsProps; propKey: string; value: FrontmatterValue }) {
  const rowProps = buildRowProps(options, propKey, {
    displayMode: getEffectiveDisplayMode(propKey, value, options.displayOverrides),
    autoMode: detectPropertyType(propKey, value),
  })
  if (options.source === 'type-derived') return <TypeDerivedPropertySlot {...rowProps} />
  return <PropertyRow {...rowProps} value={value} onDelete={options.onDelete} />
}

function PropertyEntryRows(options: PropertyEntryRowsProps) {
  const keyPrefix = options.source === 'type-derived' ? 'type-derived:' : ''
  return (
    <>
      {options.entries.map(([key, value]) => (
        <PropertyEntryRow key={`${keyPrefix}${key}`} options={options} propKey={key} value={value} />
      ))}
    </>
  )
}

type PendingSuggestedPropertyRowProps = Omit<PropertyRowsContext, 'onUpdate' | 'onDelete'> & {
  pendingSuggestedKey: string | null
}

function PendingSuggestedPropertyRow(options: PendingSuggestedPropertyRowProps) {
  const { pendingSuggestedKey, editingKey } = options
  if (!pendingSuggestedKey || editingKey !== pendingSuggestedKey) {
    return null
  }

  const suggestedMode = getSuggestedDisplayMode(pendingSuggestedKey)
  const rowProps = buildRowProps(options, pendingSuggestedKey, { displayMode: suggestedMode, autoMode: suggestedMode })
  return (
    <PropertyRow
      key={`pending:${pendingSuggestedKey}`}
      {...rowProps}
      value=""
      onUpdate={undefined}
      onDelete={undefined}
    />
  )
}

function SuggestedPropertyRows({
  properties,
  onAdd,
}: {
  properties: Array<{ key: string; label: string }>
  onAdd: (key: string) => void
}) {
  return (
    <>
      {properties.map(({ key, label }) => (
        <SuggestedPropertySlot
          key={key}
          label={label}
          displayMode={getSuggestedDisplayMode(key)}
          onAdd={() => onAdd(key)}
        />
      ))}
    </>
  )
}

type PropertyPanelState = ReturnType<typeof usePropertyPanelState>

type MissingTypeCreator = (typeName: string) => boolean | undefined | Promise<boolean | undefined>
type WorkspaceChangeHandler = (workspace: WorkspaceIdentity) => void | Promise<void>

type PanelCallbacks = {
  onUpdateProperty?: (key: string, value: FrontmatterValue) => void
  onDeleteProperty?: (key: string) => void
  onAddProperty?: (key: string, value: FrontmatterValue) => void
  onNavigate?: (target: string) => void
  onCreateMissingType?: MissingTypeCreator
  onChangeWorkspace?: WorkspaceChangeHandler
}

type MetadataSelectorsProps = PanelCallbacks & {
  entry: VaultEntry
  propertyState: PropertyPanelState
  format: NoteFormat
  locale: AppLocale
  missingTypeName: string | null
  workspaces?: WorkspaceIdentity[]
}

function MetadataSelectors(props: MetadataSelectorsProps) {
  const { entry, propertyState, locale, onUpdateProperty } = props
  return (
    <>
      <WorkspaceSelector
        currentWorkspace={entry.workspace}
        workspaces={props.workspaces ?? []}
        onChangeWorkspace={props.onChangeWorkspace}
        locale={locale}
      />
      <TypeSelector
        isA={entry.isA}
        customColorKey={propertyState.customColorKey}
        availableTypes={propertyState.availableTypes}
        typeColorKeys={propertyState.typeColorKeys}
        typeIconKeys={propertyState.typeIconKeys}
        onUpdateProperty={onUpdateProperty}
        onNavigate={props.onNavigate}
        missingTypeName={props.missingTypeName}
        onCreateMissingType={props.onCreateMissingType}
        locale={locale}
      />
      <FormatSelector
        format={props.format}
        locale={locale}
        onDeleteProperty={props.onDeleteProperty}
        onUpdateProperty={onUpdateProperty}
      />
    </>
  )
}

type PanelContentProps = MetadataSelectorsProps & {
  pendingSuggestedKey: string | null
  missingSuggested: Array<{ key: string; label: string }>
  onStartPendingSuggestedEdit: (key: string | null) => void
  onSaveSuggestedValue: (key: string, newValue: string) => void
  onAddSuggestedProperty: (key: string) => void
}

function sharedRowsContext(props: PanelContentProps) {
  const { propertyState } = props
  return {
    editingKey: propertyState.editingKey,
    vaultStatuses: propertyState.vaultStatuses,
    vaultTagsByKey: propertyState.vaultTagsByKey,
    locale: props.locale,
    onSaveList: propertyState.handleSaveList,
    onDisplayModeChange: propertyState.handleDisplayModeChange,
  }
}

function PropertyEntrySections(props: PanelContentProps) {
  const { propertyState, onUpdateProperty } = props
  const context = sharedRowsContext(props)
  return (
    <>
      <PropertyEntryRows
        {...context}
        source="frontmatter"
        entries={propertyState.propertyEntries}
        displayOverrides={propertyState.displayOverrides}
        onStartEdit={propertyState.setEditingKey}
        onSave={propertyState.handleSaveValue}
        onUpdate={onUpdateProperty}
        onDelete={props.onDeleteProperty}
      />
      <PropertyEntryRows
        {...context}
        source="type-derived"
        entries={propertyState.typeDerivedPropertyEntries}
        displayOverrides={propertyState.displayOverrides}
        onStartEdit={propertyState.setEditingKey}
        onSave={propertyState.handleSaveTypeDerivedValue}
        onUpdate={onUpdateProperty}
      />
      <PendingSuggestedPropertyRow
        {...context}
        pendingSuggestedKey={props.pendingSuggestedKey}
        onStartEdit={props.onStartPendingSuggestedEdit}
        onSave={props.onSaveSuggestedValue}
      />
    </>
  )
}

function PropertiesGrid(props: PanelContentProps) {
  const { propertyState } = props
  return (
    <div className="grid min-w-0 gap-x-2 gap-y-1.5" style={PROPERTY_PANEL_GRID_STYLE}>
      <MetadataSelectors {...props} />
      <PropertyEntrySections {...props} />
      <SuggestedPropertyRows properties={props.missingSuggested} onAdd={props.onAddSuggestedProperty} />
      {!propertyState.showAddDialog && (
        <AddPropertyButton
          locale={props.locale}
          onClick={() => propertyState.setShowAddDialog(true)}
          disabled={!props.onAddProperty}
        />
      )}
    </div>
  )
}

function DynamicPropertiesPanelContent(props: PanelContentProps) {
  const { propertyState } = props
  return (
    <div className="flex flex-col gap-3">
      <PropertiesGrid {...props} />
      {propertyState.showAddDialog && (
        <AddPropertyForm
          onAdd={propertyState.handleAdd}
          onCancel={() => propertyState.setShowAddDialog(false)}
          vaultStatuses={propertyState.vaultStatuses}
          locale={props.locale}
        />
      )}
    </div>
  )
}

interface DynamicPropertiesPanelProps extends PanelCallbacks {
  entry: VaultEntry
  content?: string | null
  frontmatter: ParsedFrontmatter
  entries?: VaultEntry[]
  workspaces?: WorkspaceIdentity[]
  locale?: AppLocale
}

function useSuggestedPropertyKeys(options: DynamicPropertiesPanelProps, propertyState: PropertyPanelState) {
  const { frontmatter, onAddProperty } = options
  const [pendingSuggestedKey, setPendingSuggestedKey] = useState<string | null>(null)
  const existingKeys = useMemo(
    () =>
      getExistingPropertyKeys(
        [...propertyState.propertyEntries, ...propertyState.typeDerivedPropertyEntries],
        frontmatter,
      ),
    [frontmatter, propertyState.propertyEntries, propertyState.typeDerivedPropertyEntries],
  )
  const missingSuggested = useMemo(
    () => getMissingSuggestedProperties(Boolean(onAddProperty), existingKeys, pendingSuggestedKey),
    [existingKeys, onAddProperty, pendingSuggestedKey],
  )
  return { pendingSuggestedKey, setPendingSuggestedKey, missingSuggested }
}

function useSuggestedPropertyFlow(options: DynamicPropertiesPanelProps, propertyState: PropertyPanelState) {
  const { onAddProperty } = options
  const { pendingSuggestedKey, setPendingSuggestedKey, missingSuggested } = useSuggestedPropertyKeys(options, propertyState)
  const actions = useSuggestedPropertyActions({
    onAddProperty,
    setEditingKey: propertyState.setEditingKey,
    setPendingSuggestedKey,
  })

  useFocusNoteIconProperty({
    onAddProperty,
    setEditingKey: propertyState.setEditingKey,
    setPendingSuggestedKey,
  })

  return {
    pendingSuggestedKey,
    missingSuggested,
    onStartPendingSuggestedEdit: actions.handlePendingSuggestedEdit,
    onSaveSuggestedValue: actions.handleSaveSuggestedValue,
    onAddSuggestedProperty: actions.handleSuggestedAdd,
  }
}

export function DynamicPropertiesPanel(options: DynamicPropertiesPanelProps) {
  const { entry, frontmatter } = options
  const propertyState = usePropertyPanelState({
    entries: options.entries,
    entryIsA: entry.isA,
    frontmatter,
    onUpdateProperty: options.onUpdateProperty,
    onDeleteProperty: options.onDeleteProperty,
    onAddProperty: options.onAddProperty,
  })
  const missingTypeName = useMemo(
    () => resolveMissingTypeName(entry.isA, propertyState.availableTypes),
    [entry.isA, propertyState.availableTypes],
  )
  const format = useMemo(() => noteFormatFromFrontmatter(frontmatter), [frontmatter])
  const suggestedFlow = useSuggestedPropertyFlow(options, propertyState)

  return (
    <DynamicPropertiesPanelContent
      entry={entry}
      propertyState={propertyState}
      missingTypeName={missingTypeName}
      format={format}
      locale={options.locale ?? 'en'}
      workspaces={options.workspaces}
      onUpdateProperty={options.onUpdateProperty}
      onDeleteProperty={options.onDeleteProperty}
      onAddProperty={options.onAddProperty}
      onNavigate={options.onNavigate}
      onCreateMissingType={options.onCreateMissingType}
      onChangeWorkspace={options.onChangeWorkspace}
      {...suggestedFlow}
    />
  )
}
