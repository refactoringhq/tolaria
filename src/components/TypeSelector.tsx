import { StackSimple, WarningCircle } from '@phosphor-icons/react'
import { useCallback, useState, type CSSProperties, type ReactNode } from 'react'
import type { FrontmatterValue } from './Inspector'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getTypeColor, getTypeLightColor, getTypeTextColor } from '../utils/typeColors'
import { getTypeIcon } from './NoteItem'
import { CreateTypeDialog } from './CreateTypeDialog'
import { PROPERTY_CHIP_STYLE } from './propertyChipStyles'
import {
  PROPERTY_PANEL_LABEL_CLASS_NAME,
  PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME,
  PROPERTY_PANEL_ROW_STYLE,
} from './propertyPanelLayout'
import { translate, type AppLocale } from '../lib/i18n'
import { PropertySearchCombobox } from './PropertySearchCombobox'
import type { PropertySearchComboboxConfig } from './usePropertySearchCombobox'

const TYPE_NONE = '__none__'
const OPEN_COMBOBOX_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Enter', ' '])

interface TypeSelectorItemProps {
  type: string
  typeColorKeys: Record<string, string | null>
  typeIconKeys: Record<string, string | null>
}

function normalizeTypeQuery({ query }: { query: string }): string {
  return query.trim().toLowerCase()
}

function buildTypeOptions({
  availableTypes,
  currentType,
  query,
}: {
  availableTypes: string[]
  currentType: string | null | undefined
  query: string
}) {
  const normalized = normalizeTypeQuery({ query })
  const types = Array.from(new Set(currentType ? [...availableTypes, currentType] : availableTypes))
  const sortedTypes = types.sort((left, right) => left.localeCompare(right))
  const filteredTypes = sortedTypes.filter((type) => normalized === '' || type.toLowerCase().includes(normalized))

  if (normalized !== '') return filteredTypes
  return [TYPE_NONE, ...filteredTypes]
}

function initialHighlightedIndex({ options, currentValue }: { options: string[]; currentValue: string }): number {
  if (options.length === 0) return -1
  const currentIndex = options.indexOf(currentValue)
  return currentIndex >= 0 ? currentIndex : 0
}

function typeMetadataValue({
  type,
  metadata,
}: {
  type: string | null | undefined
  metadata: Record<string, string | null>
}): string | null {
  if (!type) return null
  const value = Reflect.get(metadata, type)
  return typeof value === 'string' ? value : null
}

function TypeSelectorItem({ type, typeColorKeys, typeIconKeys }: TypeSelectorItemProps) {
  const Icon = getTypeIcon(type, typeMetadataValue({ type, metadata: typeIconKeys }))
  const color = getTypeColor(type, typeMetadataValue({ type, metadata: typeColorKeys }))
  return (
    <>
      {/* eslint-disable-next-line react-hooks/static-components -- icon from static map lookup */}
      <Icon width={14} height={14} style={{ color }} />
      {type}
    </>
  )
}

function TypeSelectorValue({
  isA,
  typeColorKeys,
  typeIconKeys,
  locale,
}: {
  isA?: string | null
  typeColorKeys: Record<string, string | null>
  typeIconKeys: Record<string, string | null>
  locale: AppLocale
}) {
  if (!isA)
    return <span className="truncate text-muted-foreground">{translate(locale, 'inspector.properties.none')}</span>

  return (
    <span className="flex min-w-0 items-center gap-1">
      <TypeSelectorItem type={isA} typeColorKeys={typeColorKeys} typeIconKeys={typeIconKeys} />
    </span>
  )
}

function TypeRowLabel() {
  return (
    <span className={PROPERTY_PANEL_LABEL_CLASS_NAME}>
      <span className={PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME} data-testid="type-row-icon-slot">
        <StackSimple size={14} className="shrink-0" data-testid="type-row-icon" />
      </span>
      <span className="min-w-0 truncate">Type</span>
    </span>
  )
}

function MissingTypeWarning({
  missingTypeName,
  locale,
  onCreateMissingType,
}: {
  missingTypeName: string
  locale: AppLocale
  onCreateMissingType?: (typeName: string) => boolean | undefined | Promise<boolean | undefined>
}) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const canCreateMissingType = Boolean(onCreateMissingType)

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className={cn(
              'h-6 w-6 shrink-0 rounded-md border border-[var(--feedback-warning-border)] bg-[var(--feedback-warning-bg)] p-0 text-[var(--feedback-warning-text)] shadow-none hover:brightness-95',
              !canCreateMissingType && 'cursor-default',
            )}
            data-testid="missing-type-warning"
            aria-label={translate(locale, 'inspector.properties.missingTypeAria', { type: missingTypeName })}
            onClick={canCreateMissingType ? () => setDialogOpen(true) : undefined}
          >
            <WarningCircle size={14} weight="fill" aria-hidden="true" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{translate(locale, 'inspector.properties.missingType')}</TooltipContent>
      </Tooltip>
      {canCreateMissingType && (
        <CreateTypeDialog
          open={dialogOpen}
          onClose={() => setDialogOpen(false)}
          onCreate={(typeName) => onCreateMissingType?.(typeName)}
          initialName={missingTypeName}
        />
      )}
    </>
  )
}

function TypeRowValue({
  children,
  missingTypeName,
  locale,
  onCreateMissingType,
}: {
  children: ReactNode
  missingTypeName?: string | null
  locale: AppLocale
  onCreateMissingType?: (typeName: string) => boolean | undefined | Promise<boolean | undefined>
}) {
  return (
    <div className="flex min-w-0 items-center justify-start gap-1">
      <div className="min-w-0">{children}</div>
      {missingTypeName && (
        <MissingTypeWarning
          missingTypeName={missingTypeName}
          locale={locale}
          onCreateMissingType={onCreateMissingType}
        />
      )}
    </div>
  )
}

function ReadOnlyType({
  isA,
  customColorKey,
  onNavigate,
  missingTypeName,
  locale,
  onCreateMissingType,
}: {
  isA?: string | null
  customColorKey?: string | null
  onNavigate?: (target: string) => void
  missingTypeName?: string | null
  locale: AppLocale
  onCreateMissingType?: (typeName: string) => boolean | undefined | Promise<boolean | undefined>
}) {
  if (!isA) return null
  return (
    <div className="grid min-h-7 min-w-0 grid-cols-2 items-center gap-2 px-1.5" style={PROPERTY_PANEL_ROW_STYLE}>
      <TypeRowLabel />
      <TypeRowValue missingTypeName={missingTypeName} locale={locale} onCreateMissingType={onCreateMissingType}>
        {onNavigate ? (
          <button
            type="button"
            className="min-w-0 max-w-full truncate border-none cursor-pointer ring-inset hover:ring-1 hover:ring-current"
            style={{
              ...PROPERTY_CHIP_STYLE,
              background: getTypeLightColor(isA, customColorKey),
              color: getTypeTextColor(isA, customColorKey),
              display: 'inline-flex',
              alignItems: 'center',
            }}
            onClick={() => onNavigate(isA.toLowerCase())}
            title={isA}
          >
            {isA}
          </button>
        ) : (
          <span className="text-[12px] text-secondary-foreground">{isA}</span>
        )}
      </TypeRowValue>
    </div>
  )
}

interface TypeSelectorProps {
  isA?: string | null
  customColorKey?: string | null
  availableTypes: string[]
  typeColorKeys: Record<string, string | null>
  typeIconKeys: Record<string, string | null>
  onUpdateProperty?: (key: string, value: FrontmatterValue) => void
  onNavigate?: (target: string) => void
  missingTypeName?: string | null
  onCreateMissingType?: (typeName: string) => boolean | undefined | Promise<boolean | undefined>
  locale?: AppLocale
}

export function TypeSelector({ onUpdateProperty, ...props }: TypeSelectorProps) {
  if (!onUpdateProperty) {
    return (
      <ReadOnlyType
        isA={props.isA}
        customColorKey={props.customColorKey}
        onNavigate={props.onNavigate}
        missingTypeName={props.missingTypeName}
        locale={props.locale ?? 'en'}
        onCreateMissingType={props.onCreateMissingType}
      />
    )
  }

  return <EditableTypeSelector {...props} onUpdateProperty={onUpdateProperty} />
}

type EditableTypeSelectorProps = Omit<TypeSelectorProps, 'onUpdateProperty'> & {
  onUpdateProperty: (key: string, value: FrontmatterValue) => void
}

function useTypeComboboxConfig({
  availableTypes,
  isA,
  onUpdateProperty,
}: EditableTypeSelectorProps): PropertySearchComboboxConfig<string> {
  const currentValue = isA ?? TYPE_NONE
  const buildOptions = useCallback(
    (query: string) => buildTypeOptions({ availableTypes, currentType: isA, query }),
    [availableTypes, isA],
  )
  return {
    buildOptions,
    initialIndex: (options) => initialHighlightedIndex({ options, currentValue }),
    onSelect: (value) => onUpdateProperty('type', value === TYPE_NONE ? null : value),
    openKeys: OPEN_COMBOBOX_KEYS,
  }
}

function TypeOptionLabel({ type, props }: { type: string; props: EditableTypeSelectorProps }) {
  if (type === TYPE_NONE) {
    return <span className="truncate text-muted-foreground">{translate(props.locale ?? 'en', 'inspector.properties.none')}</span>
  }
  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <TypeSelectorItem type={type} typeColorKeys={props.typeColorKeys} typeIconKeys={props.typeIconKeys} />
    </span>
  )
}

function typeTriggerStyle({ isA, typeColorKeys, customColorKey }: EditableTypeSelectorProps): CSSProperties {
  if (!isA) return { ...PROPERTY_CHIP_STYLE, background: undefined, color: undefined }
  const colorKey = typeMetadataValue({ type: isA, metadata: typeColorKeys }) ?? customColorKey
  return {
    ...PROPERTY_CHIP_STYLE,
    background: getTypeLightColor(isA, colorKey) ?? undefined,
    color: getTypeTextColor(isA, colorKey) ?? undefined,
  }
}

function EditableTypeSelector(props: EditableTypeSelectorProps) {
  const { isA, locale = 'en' } = props
  const currentValue = isA ?? TYPE_NONE
  const comboboxConfig = useTypeComboboxConfig(props)
  const searchLabel = translate(locale, 'inspector.properties.searchTypes')

  return (
    <div
      className="grid min-h-7 min-w-0 grid-cols-2 items-center gap-2 px-1.5"
      style={PROPERTY_PANEL_ROW_STYLE}
      data-testid="type-selector"
    >
      <TypeRowLabel />
      <TypeRowValue missingTypeName={props.missingTypeName} locale={locale} onCreateMissingType={props.onCreateMissingType}>
        <PropertySearchCombobox
          {...comboboxConfig}
          triggerClassName={cn(
            'h-auto max-w-full justify-between gap-1 border-none px-2 shadow-none ring-inset [&_svg]:text-current',
            isA ? 'hover:ring-1 hover:ring-current' : 'bg-muted hover:bg-accent',
          )}
          triggerStyle={typeTriggerStyle(props)}
          triggerContent={
            <span className="flex min-w-0 items-center gap-1 truncate">
              <TypeSelectorValue
                isA={isA}
                typeColorKeys={props.typeColorKeys}
                typeIconKeys={props.typeIconKeys}
                locale={locale}
              />
            </span>
          }
          searchLabel={searchLabel}
          searchTestId="type-selector-search-input"
          emptyLabel={translate(locale, 'inspector.properties.noMatchingTypes')}
          getOptionKey={(type) => type}
          isOptionSelected={(type) => type === currentValue}
          renderOption={(type) => <TypeOptionLabel type={type} props={props} />}
        />
      </TypeRowValue>
    </div>
  )
}
