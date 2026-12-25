import { Cube } from '@phosphor-icons/react'
import { useCallback, useMemo } from 'react'
import type { WorkspaceIdentity } from '../types'
import { cn } from '@/lib/utils'
import { translate, type AppLocale } from '../lib/i18n'
import { PROPERTY_CHIP_STYLE } from './propertyChipStyles'
import {
  PROPERTY_PANEL_LABEL_CLASS_NAME,
  PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME,
  PROPERTY_PANEL_ROW_STYLE,
} from './propertyPanelLayout'
import { PropertySearchCombobox } from './PropertySearchCombobox'
import type { PropertySearchComboboxConfig } from './usePropertySearchCombobox'

const OPEN_COMBOBOX_KEYS = new Set(['ArrowDown', 'ArrowUp'])

interface WorkspaceSelectorProps {
  currentWorkspace?: WorkspaceIdentity | null
  locale?: AppLocale
  onChangeWorkspace?: (workspace: WorkspaceIdentity) => void | Promise<void>
  workspaces: WorkspaceIdentity[]
}

function normalizeWorkspaceQuery(query: string): string {
  return query.trim().toLowerCase()
}

function workspaceColor(workspace?: WorkspaceIdentity | null): string | undefined {
  return workspace?.color ? `var(--accent-${workspace.color})` : undefined
}

function workspaceLightColor(workspace?: WorkspaceIdentity | null): string | undefined {
  return workspace?.color ? `var(--accent-${workspace.color}-light)` : undefined
}

function uniqueWorkspaceOptions(
  workspaces: WorkspaceIdentity[],
  currentWorkspace?: WorkspaceIdentity | null,
): WorkspaceIdentity[] {
  const byPath = new Map<string, WorkspaceIdentity>()
  for (const workspace of workspaces) {
    if (workspace.available === false || workspace.mounted === false) continue
    byPath.set(workspace.path, workspace)
  }
  if (currentWorkspace) byPath.set(currentWorkspace.path, currentWorkspace)
  return [...byPath.values()].sort((left, right) => left.label.localeCompare(right.label))
}

function buildWorkspaceOptions({
  currentWorkspace,
  query,
  workspaces,
}: {
  currentWorkspace?: WorkspaceIdentity | null
  query: string
  workspaces: WorkspaceIdentity[]
}): WorkspaceIdentity[] {
  const normalizedQuery = normalizeWorkspaceQuery(query)
  return uniqueWorkspaceOptions(workspaces, currentWorkspace).filter((workspace) => {
    if (normalizedQuery === '') return true
    return workspace.label.toLowerCase().includes(normalizedQuery)
      || workspace.alias.toLowerCase().includes(normalizedQuery)
  })
}

function initialHighlightedIndex({
  currentWorkspace,
  options,
}: {
  currentWorkspace?: WorkspaceIdentity | null
  options: WorkspaceIdentity[]
}): number {
  if (options.length === 0) return -1
  const currentIndex = options.findIndex((workspace) => workspace.path === currentWorkspace?.path)
  return currentIndex >= 0 ? currentIndex : 0
}

function reportWorkspaceChangeFailure(error: unknown) {
  console.error('Failed to change workspace:', error)
}

function WorkspaceRowLabel({ locale }: { locale: AppLocale }) {
  return (
    <span className={PROPERTY_PANEL_LABEL_CLASS_NAME}>
      <span
        className={PROPERTY_PANEL_LABEL_ICON_SLOT_CLASS_NAME}
        data-testid="workspace-row-icon-slot"
      >
        <Cube size={14} className="shrink-0" data-testid="workspace-row-icon" />
      </span>
      <span className="min-w-0 truncate">{translate(locale, 'inspector.properties.workspace')}</span>
    </span>
  )
}

function WorkspaceSelectorValue({
  currentWorkspace,
  locale,
}: {
  currentWorkspace?: WorkspaceIdentity | null
  locale: AppLocale
}) {
  if (!currentWorkspace) {
    return <span className="truncate text-muted-foreground">{translate(locale, 'inspector.properties.none')}</span>
  }
  return <span className="min-w-0 truncate">{currentWorkspace.label}</span>
}

function ReadOnlyWorkspaceSelector({
  currentWorkspace,
  locale,
}: {
  currentWorkspace?: WorkspaceIdentity | null
  locale: AppLocale
}) {
  if (!currentWorkspace) return null
  return (
    <div className="grid min-h-7 min-w-0 grid-cols-2 items-center gap-2 px-1.5" style={PROPERTY_PANEL_ROW_STYLE}>
      <WorkspaceRowLabel locale={locale} />
      <span
        className="min-w-0 max-w-full truncate text-[12px] font-medium"
        style={{
          ...PROPERTY_CHIP_STYLE,
          background: workspaceLightColor(currentWorkspace) ?? 'var(--muted)',
          color: workspaceColor(currentWorkspace) ?? 'var(--secondary-foreground)',
          display: 'inline-flex',
          alignItems: 'center',
        }}
        title={currentWorkspace.label}
      >
        {currentWorkspace.label}
      </span>
    </div>
  )
}

export function WorkspaceSelector({
  currentWorkspace,
  locale = 'en',
  onChangeWorkspace,
  workspaces,
}: WorkspaceSelectorProps) {
  const optionsForVisibility = useMemo(
    () => uniqueWorkspaceOptions(workspaces, currentWorkspace),
    [currentWorkspace, workspaces],
  )

  if (!currentWorkspace || optionsForVisibility.length <= 1) return null
  if (!onChangeWorkspace) {
    return <ReadOnlyWorkspaceSelector currentWorkspace={currentWorkspace} locale={locale} />
  }

  return (
    <EditableWorkspaceSelector
      currentWorkspace={currentWorkspace}
      locale={locale}
      onChangeWorkspace={onChangeWorkspace}
      workspaces={optionsForVisibility}
    />
  )
}

type EditableWorkspaceSelectorProps = {
  currentWorkspace: WorkspaceIdentity
  locale: AppLocale
  onChangeWorkspace: (workspace: WorkspaceIdentity) => void | Promise<void>
  workspaces: WorkspaceIdentity[]
}

function useWorkspaceComboboxConfig({
  currentWorkspace,
  onChangeWorkspace,
  workspaces,
}: EditableWorkspaceSelectorProps): PropertySearchComboboxConfig<WorkspaceIdentity> {
  const buildOptions = useCallback(
    (query: string) => buildWorkspaceOptions({ currentWorkspace, query, workspaces }),
    [currentWorkspace, workspaces],
  )
  return {
    buildOptions,
    initialIndex: (options) => initialHighlightedIndex({ currentWorkspace, options }),
    enterSelectsWithoutHighlight: true,
    onSelect: (workspace) => {
      if (workspace.path === currentWorkspace.path) return
      void Promise.resolve(onChangeWorkspace(workspace)).catch(reportWorkspaceChangeFailure)
    },
    openKeys: OPEN_COMBOBOX_KEYS,
  }
}

function EditableWorkspaceSelector(props: EditableWorkspaceSelectorProps) {
  const { currentWorkspace, locale } = props
  const comboboxConfig = useWorkspaceComboboxConfig(props)

  return (
    <div
      className="grid min-h-7 min-w-0 grid-cols-2 items-center gap-2 px-1.5"
      style={PROPERTY_PANEL_ROW_STYLE}
      data-testid="workspace-selector"
    >
      <WorkspaceRowLabel locale={locale} />
      <div className="flex min-w-0 items-center justify-start">
        <PropertySearchCombobox
          {...comboboxConfig}
          triggerLabel={currentWorkspace.label}
          triggerClassName={cn(
            'h-auto max-w-full justify-between gap-1 border-none px-2 shadow-none ring-inset [&_svg]:text-current',
            'hover:ring-1 hover:ring-current',
          )}
          triggerStyle={{
            ...PROPERTY_CHIP_STYLE,
            background: workspaceLightColor(currentWorkspace) ?? undefined,
            color: workspaceColor(currentWorkspace) ?? undefined,
          }}
          triggerContent={
            <span className="flex min-w-0 items-center truncate">
              <WorkspaceSelectorValue currentWorkspace={currentWorkspace} locale={locale} />
            </span>
          }
          searchLabel={translate(locale, 'inspector.properties.searchWorkspaces')}
          searchTestId="workspace-selector-search-input"
          emptyLabel={translate(locale, 'inspector.properties.noMatchingWorkspaces')}
          getOptionKey={(workspace) => workspace.path}
          isOptionSelected={(workspace) => workspace.path === currentWorkspace.path}
          renderOption={(workspace) => <span className="min-w-0 truncate">{workspace.label}</span>}
        />
      </div>
    </div>
  )
}
