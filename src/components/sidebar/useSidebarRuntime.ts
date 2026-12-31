import { type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useCallback } from 'react'
import type { VaultEntry } from '../../types'
import { isTypeSectionVisible } from '../../utils/typeVisibility'
import { countByFilter } from '../../utils/noteListHelpers'
import { optionalHandler } from '../../utils/optionalHandler'
import type { SidebarSectionProps } from './SidebarSections'
import { computeReorder, useEntryCounts, useSidebarCollapsed, useSidebarSections } from './sidebarHooks'
import type { SidebarProps } from './sidebarTypes'
import { useSidebarTypeInteractions } from './useSidebarTypeInteractions'

function useSidebarDndSensors() {
  return useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )
}

function invokeTypeVisibilityToggle(
  onToggleTypeVisibility: SidebarProps['onToggleTypeVisibility'],
  type: string,
  typeEntryPath?: string,
) {
  if (typeEntryPath) {
    onToggleTypeVisibility?.(type, typeEntryPath)
    return
  }
  onToggleTypeVisibility?.(type)
}

function ownTypeEntry(typeEntryMap: Record<string, VaultEntry>, type: string): VaultEntry | undefined {
  if (!Object.hasOwn(typeEntryMap, type)) return undefined
  return Reflect.get(typeEntryMap, type) as VaultEntry
}

interface SidebarSectionCallbackOptions {
  entries: VaultEntry[]
  typeVisibility: ReturnType<typeof useSidebarSections>['typeVisibility']
  typeEntryMap: ReturnType<typeof useSidebarSections>['typeEntryMap']
  sectionIds: string[]
  onSelectNote: SidebarProps['onSelectNote']
  onReorderSections: SidebarProps['onReorderSections']
  onToggleTypeVisibility: SidebarProps['onToggleTypeVisibility']
}

function useSidebarSectionCallbacks({
  entries,
  typeVisibility,
  typeEntryMap,
  sectionIds,
  onSelectNote,
  onReorderSections,
  onToggleTypeVisibility,
}: SidebarSectionCallbackOptions) {
  const isSectionVisible = useCallback(
    (type: string) => isTypeSectionVisible(entries, type, typeVisibility),
    [entries, typeVisibility],
  )
  const toggleVisibility = useCallback(
    (type: string, typeEntryPath?: string) => {
      invokeTypeVisibilityToggle(onToggleTypeVisibility, type, typeEntryPath)
    },
    [onToggleTypeVisibility],
  )
  const selectTypeNote = useCallback(
    (type: string) => {
      const typeEntry = ownTypeEntry(typeEntryMap, type) ?? ownTypeEntry(typeEntryMap, type.toLowerCase())
      if (typeEntry) onSelectNote?.(typeEntry)
    },
    [onSelectNote, typeEntryMap],
  )
  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      if (!over || active.id === over.id) return
      const reordered = computeReorder(sectionIds, active.id as string, over.id as string)
      if (reordered) onReorderSections?.(reordered.map((typeName, order) => ({ typeName, order })))
    },
    [sectionIds, onReorderSections],
  )

  return {
    handleDragEnd: optionalHandler(onReorderSections, handleDragEnd),
    isSectionVisible,
    selectTypeNote,
    toggleVisibility: optionalHandler(onToggleTypeVisibility, toggleVisibility),
  }
}

function buildSidebarSectionProps(
  options: SidebarProps,
  typeInteractions: ReturnType<typeof useSidebarTypeInteractions>,
  selectTypeNote: (type: string) => void,
): SidebarSectionProps {
  return {
    entries: options.entries,
    selection: options.selection,
    locale: options.locale ?? 'en',
    onSelect: options.onSelect,
    onContextMenu: typeInteractions.handleContextMenu,
    renamingType: typeInteractions.renamingType,
    renameInitialValue: typeInteractions.renameInitialValue,
    onRenameSubmit: typeInteractions.handleRenameSubmit,
    onRenameCancel: typeInteractions.cancelRename,
    onStartRename: typeInteractions.handleStartRename,
    onSelectTypeNote: selectTypeNote,
  }
}

export function useSidebarRuntime(options: SidebarProps) {
  const { entries, allNotesFileVisibility, pluralizeTypeLabels = true, typeDefinitions = [], isPinnedView = false } = options
  const sectionEntries = isPinnedView ? [...entries, ...typeDefinitions] : entries
  const { typeEntryMap, typeVisibility, allSectionGroups, visibleSections, sectionIds } = useSidebarSections(
    sectionEntries,
    pluralizeTypeLabels,
  )
  const displayedSections = isPinnedView
    ? visibleSections.filter((group) => countByFilter(entries, group.type).open > 0)
    : visibleSections
  const { activeCount, archivedCount } = useEntryCounts(entries, allNotesFileVisibility)
  const { collapsed: groupCollapsed, toggle: toggleGroup } = useSidebarCollapsed()
  const typeInteractions = useSidebarTypeInteractions({
    allSectionGroups,
    typeEntryMap,
    onCustomizeType: options.onCustomizeType,
    onUpdateTypeTemplate: options.onUpdateTypeTemplate,
    onRenameSection: options.onRenameSection,
    onDeleteType: options.onDeleteType,
  })
  const { handleDragEnd, isSectionVisible, selectTypeNote, toggleVisibility } = useSidebarSectionCallbacks({
    entries,
    typeVisibility,
    typeEntryMap,
    sectionIds,
    onSelectNote: options.onSelectNote,
    onReorderSections: options.onReorderSections,
    onToggleTypeVisibility: options.onToggleTypeVisibility,
  })
  const sensors = useSidebarDndSensors()

  return {
    activeCount,
    allSectionGroups,
    archivedCount,
    groupCollapsed,
    handleDragEnd,
    isSectionVisible,
    sectionIds,
    sectionProps: buildSidebarSectionProps(options, typeInteractions, selectTypeNote),
    sensors,
    toggleGroup,
    toggleVisibility,
    typeEntryMap,
    typeVisibility,
    typeInteractions,
    visibleSections: displayedSections,
  }
}
